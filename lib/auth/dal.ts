import { cache } from "react";
import { eq } from "drizzle-orm";
import { forbidden, unauthorized } from "next/navigation";
import { db } from "@/db";
import { users, userRole } from "@/db/schema";
import { auth } from "./server";

export type Role = (typeof userRole.enumValues)[number];

const ROLE_RANK: Record<Role, number> = {
  technician: 1,
  power_user: 2,
  admin: 3,
};

export const ROLE_LABELS: Record<Role, string> = {
  technician: "User",
  power_user: "Power user",
  admin: "Admin",
};

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: Role;
};

/** Cached per-request: resolves the signed-in Neon Auth identity to our `users` row. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const { data: session } = await auth.getSession();
  if (!session?.user) return null;

  const [row] = await db.select().from(users).where(eq(users.id, session.user.id));
  if (!row || !row.isActive) return null;

  return { id: row.id, email: row.email, name: row.name, role: row.role };
});

export function roleAtLeast(user: SessionUser | null, role: Role): boolean {
  if (!user) return false;
  return ROLE_RANK[user.role] >= ROLE_RANK[role];
}

/** Security boundary for pages/actions: throws (401) if not signed in with an active account. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) unauthorized();
  return user;
}

/** Security boundary for pages/actions: throws (403) if role is below the minimum required. */
export async function requireRole(role: Role): Promise<SessionUser> {
  const user = await requireUser();
  if (!roleAtLeast(user, role)) forbidden();
  return user;
}
