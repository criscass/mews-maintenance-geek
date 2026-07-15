"use server";

import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users, type userRole } from "@/db/schema";
import { requireRole } from "@/lib/auth/dal";
import { auth } from "@/lib/auth/server";

type AppRole = (typeof userRole.enumValues)[number];

/** Neon Auth's own role only gates auth.admin.* calls; app permissions live on our users.role. */
function toAuthRole(role: AppRole): "admin" | "user" {
  return role === "admin" ? "admin" : "user";
}

export async function createUserAction(formData: FormData) {
  await requireRole("admin");

  const email = String(formData.get("email") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const role = String(formData.get("role") ?? "technician") as AppRole;

  const result = await auth.admin.createUser({
    email,
    password,
    name,
    role: toAuthRole(role),
  });
  if (result.error || !result.data) {
    throw new Error(result.error?.message ?? "Could not create user");
  }
  const authUser = result.data.user;

  await db.insert(users).values({
    id: authUser.id,
    email,
    name,
    role,
    isActive: true,
  });

  revalidatePath("/admin/users");
}

export async function setRoleAction(formData: FormData) {
  const currentUser = await requireRole("admin");

  const userId = String(formData.get("userId"));
  const role = String(formData.get("role")) as AppRole;

  if (userId === currentUser.id && role !== "admin") {
    throw new Error("You cannot remove your own admin role.");
  }
  if (role !== "admin") {
    const [target] = await db.select().from(users).where(eq(users.id, userId));
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, "admin"));
    if (target?.role === "admin" && count <= 1) {
      throw new Error("Cannot remove the last admin.");
    }
  }

  await db.update(users).set({ role }).where(eq(users.id, userId));
  await auth.admin.setRole({ userId, role: toAuthRole(role) });

  revalidatePath("/admin/users");
}

export async function deactivateUserAction(formData: FormData) {
  const currentUser = await requireRole("admin");

  const userId = String(formData.get("userId"));
  if (userId === currentUser.id) {
    throw new Error("You cannot deactivate your own account.");
  }

  await db.update(users).set({ isActive: false }).where(eq(users.id, userId));
  await auth.admin.banUser({ userId });

  revalidatePath("/admin/users");
}

export async function reactivateUserAction(formData: FormData) {
  await requireRole("admin");

  const userId = String(formData.get("userId"));
  await db.update(users).set({ isActive: true }).where(eq(users.id, userId));
  await auth.admin.unbanUser({ userId });

  revalidatePath("/admin/users");
}
