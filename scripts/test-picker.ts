/**
 * End-to-end test of the Phase 2 cycle against the Mews demo environment:
 * create campaign -> run picker -> verify blocks in Mews -> re-run (idempotent)
 * -> mark one done -> skip one -> cleanup -> verify DB and Mews state.
 * Cleans up after itself (archives campaign, deletes its blocks).
 * Run: npx tsx scripts/test-picker.ts
 */
import "dotenv/config";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { campaignRooms, campaigns, hotels, maintenanceLog, mewsBlocks } from "../db/schema";
import { archiveCampaign, createCampaign, activateCampaign } from "../lib/campaigns";
import { runPickerForHotel } from "../lib/picker/run";
import { runCleanup } from "../lib/picker/cleanup";
import { markRoomDone, skipRoom } from "../lib/work";
import { mewsClientForHotel } from "../lib/sync/rooms";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

async function main() {
  const [hotel] = await db.select().from(hotels).where(eq(hotels.isActive, true));
  if (!hotel) throw new Error("No hotel seeded — run seed:demo first");
  console.log(`Hotel: ${hotel.name}`);

  // 1. Create + activate a small test campaign (quota 3, generous window).
  const { campaign, roomCount } = await createCampaign({
    hotelId: hotel.id,
    name: `E2E test ${Date.now()}`,
    taskDescription: "End-to-end picker test — safe to delete",
    dailyQuota: 3,
    blockStart: "00:30",
    blockEnd: "23:30",
  });
  console.log(`\n1. Campaign created with ${roomCount} rooms in scope`);
  assert(roomCount > 100, "scope expanded to many rooms");
  await activateCampaign(campaign.id);

  try {
    // 2. First picker run.
    const run1 = await runPickerForHotel(hotel);
    const c1 = run1.campaigns.find((c) => c.campaignId === campaign.id);
    console.log(`\n2. Picker run 1:`, JSON.stringify(c1?.blockedRooms, null, 2));
    assert(c1 && c1.blockedRooms.length === 3, "picker blocked exactly quota (3) rooms");

    // 3. Blocks actually exist in Mews. getAll is eventually consistent
    // (fresh writes appear after ~5s), so poll briefly.
    const client = mewsClientForHotel(hotel);
    const ourBlocks = await db
      .select()
      .from(mewsBlocks)
      .innerJoin(campaignRooms, eq(mewsBlocks.campaignRoomId, campaignRooms.id))
      .where(eq(campaignRooms.campaignId, campaign.id));
    const mewsIds = ourBlocks.map((b) => b.mews_blocks.mewsBlockId);
    const now = new Date();
    let found: Awaited<ReturnType<typeof client.getResourceBlocks>> = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 5000));
      const inMews = await client.getResourceBlocks({
        StartUtc: new Date(now.getTime() - 24 * 3600e3).toISOString(),
        EndUtc: new Date(now.getTime() + 24 * 3600e3).toISOString(),
      });
      found = inMews.filter((b) => mewsIds.includes(b.Id));
      if (found.length === mewsIds.length) break;
    }
    console.log(`\n3. Verified in Mews:`);
    assert(found.length === 3, "all 3 blocks visible in Mews via getAll");
    assert(found.every((b) => b.Type === "InternalUse"), "blocks are InternalUse");

    // 4. Idempotency: second run must add nothing.
    const run2 = await runPickerForHotel(hotel);
    const c2 = run2.campaigns.find((c) => c.campaignId === campaign.id);
    console.log(`\n4. Picker run 2 (idempotency):`);
    assert(c2 && c2.blockedRooms.length === 0, "re-run created no new blocks");
    assert(c2 && c2.alreadyBlockedToday === 3, "re-run saw 3 already blocked");

    // 5. Mark one done -> history + block released in Mews.
    const blocked = await db
      .select()
      .from(campaignRooms)
      .where(and(eq(campaignRooms.campaignId, campaign.id), eq(campaignRooms.status, "blocked")));
    await markRoomDone({ campaignRoomId: blocked[0].id, notes: "test done" });
    const [logEntry] = await db
      .select()
      .from(maintenanceLog)
      .where(eq(maintenanceLog.campaignRoomId, blocked[0].id));
    console.log(`\n5. Done flow:`);
    assert(logEntry, "maintenance_log entry written");
    let remaining = -1;
    for (let attempt = 0; attempt < 6; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 5000));
      const afterDone = await client.getResourceBlocks({
        StartUtc: new Date(now.getTime() - 24 * 3600e3).toISOString(),
        EndUtc: new Date(now.getTime() + 24 * 3600e3).toISOString(),
      });
      remaining = afterDone.filter((b) => mewsIds.includes(b.Id)).length;
      if (remaining === 2) break;
    }
    assert(remaining === 2, "done room's Mews block deleted (2 remain)");

    // 6. Skip one -> back to pending, block released.
    await skipRoom({ campaignRoomId: blocked[1].id, reason: "test skip" });
    const [skipped] = await db
      .select()
      .from(campaignRooms)
      .where(eq(campaignRooms.id, blocked[1].id));
    console.log(`\n6. Skip flow:`);
    assert(skipped.status === "pending" && skipped.skipCount === 1, "skipped room back to pending");

    // 7. Cleanup run (blocks not yet expired — should be a no-op for ours).
    const cleanup = await runCleanup();
    console.log(`\n7. Cleanup:`, cleanup);
    assert(typeof cleanup.expiredBlocks === "number", "cleanup ran");
  } finally {
    // 8. Tidy: delete any remaining Mews blocks of this campaign, archive it.
    const leftover = await db
      .select()
      .from(mewsBlocks)
      .innerJoin(campaignRooms, eq(mewsBlocks.campaignRoomId, campaignRooms.id))
      .where(
        and(eq(campaignRooms.campaignId, campaign.id), eq(mewsBlocks.status, "active")),
      );
    if (leftover.length) {
      const client = mewsClientForHotel(hotel);
      await client.deleteResourceBlocks(leftover.map((l) => l.mews_blocks.mewsBlockId));
      await db
        .update(mewsBlocks)
        .set({ status: "released" })
        .where(inArray(mewsBlocks.id, leftover.map((l) => l.mews_blocks.id)));
    }
    await archiveCampaign(campaign.id);
    console.log(`\n8. Cleaned up: ${leftover.length} blocks deleted, campaign archived.`);
  }

  console.log("\nAll Phase 2 end-to-end checks passed ✅");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
