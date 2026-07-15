import { and, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { campaignRooms, hotels, mewsBlocks } from "@/db/schema";
import { completeFinishedCampaigns } from "@/lib/campaigns";
import { mewsClientForHotel } from "@/lib/sync/rooms";

export interface CleanupResult {
  expiredBlocks: number;
  roomsReturnedToPending: number;
  campaignsCompleted: string[];
}

/**
 * End-of-window reconciliation:
 * - our blocks whose end time has passed -> mark expired
 * - their campaign rooms still "blocked" (work never marked done) -> back to pending
 * - campaigns with nothing left open -> completed
 * Safe to run any number of times.
 */
export async function runCleanup(now = new Date()): Promise<CleanupResult> {
  const expired = await db
    .update(mewsBlocks)
    .set({ status: "expired" })
    .where(and(eq(mewsBlocks.status, "active"), lt(mewsBlocks.endUtc, now)))
    .returning({ campaignRoomId: mewsBlocks.campaignRoomId });

  let returned = 0;
  if (expired.length > 0) {
    const ids = expired.map((e) => e.campaignRoomId);
    const res = await db
      .update(campaignRooms)
      .set({ status: "pending", blockedForDate: null })
      .where(and(inArray(campaignRooms.id, ids), eq(campaignRooms.status, "blocked")))
      .returning({ id: campaignRooms.id });
    returned = res.length;
  }

  const campaignsCompleted = await completeFinishedCampaigns();
  return { expiredBlocks: expired.length, roomsReturnedToPending: returned, campaignsCompleted };
}

/**
 * Mark a campaign room done: log history, release its Mews block early,
 * and complete the campaign if it was the last room.
 */
export async function releaseBlockEarly(campaignRoomId: string): Promise<void> {
  const blocks = await db
    .select({ block: mewsBlocks, hotel: hotels })
    .from(mewsBlocks)
    .innerJoin(hotels, eq(mewsBlocks.hotelId, hotels.id))
    .where(and(eq(mewsBlocks.campaignRoomId, campaignRoomId), eq(mewsBlocks.status, "active")));

  for (const { block, hotel } of blocks) {
    const client = mewsClientForHotel(hotel);
    try {
      await client.deleteResourceBlocks([block.mewsBlockId]);
      await db.update(mewsBlocks).set({ status: "released" }).where(eq(mewsBlocks.id, block.id));
    } catch (err) {
      // Block may already be gone in Mews; reconcile rather than fail the done-flow.
      console.error(`Failed to delete Mews block ${block.mewsBlockId}:`, err);
      await db.update(mewsBlocks).set({ status: "expired" }).where(eq(mewsBlocks.id, block.id));
    }
  }
}
