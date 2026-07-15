/**
 * Seed the database with the Mews demo hotel and run a first room sync.
 * Requires DATABASE_URL, TOKEN_ENCRYPTION_KEY and MEWS_* in .env.
 * Run: npx tsx scripts/seed-demo.ts
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { hotels } from "../db/schema";
import { encryptToken } from "../lib/crypto";
import { syncRooms } from "../lib/sync/rooms";

async function main() {
  const accessToken = process.env.MEWS_DEMO_ACCESS_TOKEN;
  if (!accessToken) throw new Error("MEWS_DEMO_ACCESS_TOKEN is not set");

  const name = "Demo Hotel (Mews sandbox)";
  const existing = await db.select().from(hotels).where(eq(hotels.name, name));

  let hotelId: string;
  if (existing.length > 0) {
    hotelId = existing[0].id;
    console.log(`Hotel already seeded: ${hotelId}`);
  } else {
    const [hotel] = await db
      .insert(hotels)
      .values({
        name,
        mewsAccessTokenEncrypted: encryptToken(accessToken),
        timezone: "Europe/Budapest",
      })
      .returning();
    hotelId = hotel.id;
    console.log(`Created hotel ${hotelId}`);
  }

  const result = await syncRooms(hotelId);
  console.log(`Synced ${result.total} rooms (${result.deactivated} deactivated)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
