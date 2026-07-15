import { eq } from "drizzle-orm";
import { db } from "@/db";
import { hotels } from "@/db/schema";
import { completeFinishedCampaigns, spawnDueRecurrences } from "@/lib/campaigns";
import { syncRooms, type RoomSyncResult } from "@/lib/sync/rooms";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Daily read-only maintenance: mirror Mews rooms into our DB and run
 * campaign lifecycle. Never writes to Mews.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const activeHotels = await db.select().from(hotels).where(eq(hotels.isActive, true));
    const synced: RoomSyncResult[] = [];
    for (const hotel of activeHotels) {
      synced.push(await syncRooms(hotel.id));
    }
    const campaignsCompleted = await completeFinishedCampaigns();
    const recurrencesSpawned = await spawnDueRecurrences();
    return Response.json({ ok: true, synced, campaignsCompleted, recurrencesSpawned });
  } catch (err) {
    console.error("Daily maintenance failed:", err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
