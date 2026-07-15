/**
 * Bootstrap the first admin account. Run once, before /admin/users exists to use instead.
 * Run: npx tsx scripts/bootstrap-admin.ts <email> <name> <password>
 *
 * Signs up directly against the Neon Auth REST endpoint (plain fetch, not the
 * Next.js SDK, since auth.signUp.email needs a request context to write
 * cookies) then links the resulting identity into our `users` table as admin.
 * Afterwards, grant Neon Auth's own admin capability in the Neon Console:
 * Auth -> Users -> <email> -> Make admin.
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { users } from "../db/schema";

async function main() {
  const [email, name, password] = process.argv.slice(2);
  if (!email || !name || !password) {
    console.error("Usage: npx tsx scripts/bootstrap-admin.ts <email> <name> <password>");
    process.exit(1);
  }

  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  if (!baseUrl) throw new Error("NEON_AUTH_BASE_URL is not set");

  // Better Auth requires an Origin header when callbackURL is not absolute.
  const res = await fetch(`${baseUrl}/sign-up/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
    },
    body: JSON.stringify({ email, name, password }),
  });
  if (!res.ok) {
    throw new Error(`Sign-up failed (${res.status}): ${await res.text()}`);
  }

  const result = await db.execute(
    sql`SELECT id FROM neon_auth."user" WHERE email = ${email} LIMIT 1`
  );
  const authUser = result.rows[0] as { id: string } | undefined;
  if (!authUser) throw new Error(`No neon_auth.user row found for ${email} after sign-up`);

  const [existing] = await db.select().from(users).where(eq(users.id, authUser.id));
  if (existing) {
    await db
      .update(users)
      .set({ role: "admin", isActive: true })
      .where(eq(users.id, authUser.id));
  } else {
    await db.insert(users).values({
      id: authUser.id,
      email,
      name,
      role: "admin",
      isActive: true,
    });
  }

  console.log(`Bootstrapped admin ${email} (id ${authUser.id}).`);
  console.log(`Now: Neon Console -> Auth -> Users -> ${email} -> Make admin.`);
}

main().then(() => process.exit(0));
