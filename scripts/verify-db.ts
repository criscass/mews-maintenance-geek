import "dotenv/config";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { hotels, rooms } from "../db/schema";

async function main() {
  const [h] = await db.select().from(hotels);
  console.log(`Hotel: ${h.name} (tz ${h.timezone})`);
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(rooms);
  console.log(`Rooms in DB: ${count}`);
  const byFloor = await db
    .select({ floor: rooms.floor, n: sql<number>`count(*)::int` })
    .from(rooms)
    .groupBy(rooms.floor)
    .orderBy(rooms.floor);
  console.log("Rooms per floor:", byFloor.map((f) => `${f.floor ?? "?"}:${f.n}`).join("  "));
  const sample = await db
    .select({ name: rooms.name, floor: rooms.floor, state: rooms.state, cat: rooms.categoryName })
    .from(rooms)
    .limit(5);
  for (const r of sample) console.log(`  ${r.name}  floor=${r.floor}  state=${r.state}  cat=${r.cat ?? "-"}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
