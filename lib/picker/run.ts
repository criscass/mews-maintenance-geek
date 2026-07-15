import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { campaignRooms, campaigns, hotels, mewsBlocks, rooms } from "@/db/schema";
import type { MewsReservation, MewsResourceBlock } from "@/lib/mews/types";
import { mewsClientForHotel, syncRooms } from "@/lib/sync/rooms";
import { localDateParts, localDateString, localDayIntervalUtc, localTimeToUtc } from "@/lib/time";
import { classifyRoom, sortCandidates, type CandidateRoom } from "./eligibility";
import { completeFinishedCampaigns, spawnDueRecurrences } from "@/lib/campaigns";

const MIN_WORK_WINDOW_MS = 30 * 60 * 1000;

export interface CampaignPickResult {
  campaignId: string;
  campaignName: string;
  blockedRooms: { roomName: string; kind: "vacant" | "departure"; startUtc: string; endUtc: string }[];
  alreadyBlockedToday: number;
  pendingLeft: number;
}

export interface HotelPickResult {
  hotelId: string;
  hotelName: string;
  date: string;
  roomsSynced: number;
  campaigns: CampaignPickResult[];
}

interface PickerContext {
  reservationsByRoom: Map<string, MewsReservation[]>;
  blocksByRoom: Map<string, MewsResourceBlock[]>;
}

function groupBy<T>(items: T[], key: (item: T) => string | null): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    if (!k) continue;
    const list = map.get(k);
    if (list) list.push(item);
    else map.set(k, [item]);
  }
  return map;
}

/** Run the daily picker for every active hotel. Idempotent per local day. */
export async function runDailyPicker(now = new Date()): Promise<HotelPickResult[]> {
  const activeHotels = await db.select().from(hotels).where(eq(hotels.isActive, true));
  const results: HotelPickResult[] = [];
  for (const hotel of activeHotels) {
    results.push(await runPickerForHotel(hotel, now));
  }
  await completeFinishedCampaigns();
  await spawnDueRecurrences();
  return results;
}

export async function runPickerForHotel(
  hotel: typeof hotels.$inferSelect,
  now = new Date(),
): Promise<HotelPickResult> {
  const sync = await syncRooms(hotel.id);
  const today = localDateString(hotel.timezone, now);

  const activeCampaigns = await db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.hotelId, hotel.id), eq(campaigns.status, "active")));

  const result: HotelPickResult = {
    hotelId: hotel.id,
    hotelName: hotel.name,
    date: today,
    roomsSynced: sync.total,
    campaigns: [],
  };
  if (activeCampaigns.length === 0) return result;

  // One Mews context per hotel, shared by all campaigns.
  const client = mewsClientForHotel(hotel);
  const { startUtc, endUtc } = localDayIntervalUtc(hotel.timezone, now);
  const interval = { StartUtc: startUtc.toISOString(), EndUtc: endUtc.toISOString() };
  const [reservations, existingBlocks] = await Promise.all([
    client.getReservations(interval),
    client.getResourceBlocks(interval),
  ]);
  const ctx: PickerContext = {
    reservationsByRoom: groupBy(reservations, (r) => r.AssignedResourceId),
    blocksByRoom: groupBy(existingBlocks, (b) => b.AssignedResourceId),
  };

  // Rooms blocked in this run get excluded for subsequent campaigns too.
  for (const campaign of activeCampaigns) {
    const pick = await runPickerForCampaign(hotel, campaign, ctx, now);
    result.campaigns.push(pick);
  }
  return result;
}

async function runPickerForCampaign(
  hotel: typeof hotels.$inferSelect,
  campaign: typeof campaigns.$inferSelect,
  ctx: PickerContext,
  now: Date,
): Promise<CampaignPickResult> {
  const today = localDateString(hotel.timezone, now);
  const dayParts = localDateParts(hotel.timezone, now);
  const { startUtc: dayStartUtc, endUtc: dayEndUtc } = localDayIntervalUtc(hotel.timezone, now);
  const blockStartUtc = localTimeToUtc(hotel.timezone, dayParts, campaign.blockStart.slice(0, 5));
  const blockEndUtc = localTimeToUtc(hotel.timezone, dayParts, campaign.blockEnd.slice(0, 5));

  const pending = await db
    .select({ campaignRoom: campaignRooms, room: rooms })
    .from(campaignRooms)
    .innerJoin(rooms, eq(campaignRooms.roomId, rooms.id))
    .where(and(eq(campaignRooms.campaignId, campaign.id), eq(campaignRooms.status, "pending"), eq(rooms.isActive, true)));

  // Idempotency: count rooms already blocked for today toward the quota.
  const [{ blockedToday }] = await db
    .select({ blockedToday: sql<number>`count(*)::int` })
    .from(campaignRooms)
    .where(
      and(
        eq(campaignRooms.campaignId, campaign.id),
        eq(campaignRooms.status, "blocked"),
        eq(campaignRooms.blockedForDate, today),
      ),
    );

  const summary: CampaignPickResult = {
    campaignId: campaign.id,
    campaignName: campaign.name,
    blockedRooms: [],
    alreadyBlockedToday: blockedToday,
    pendingLeft: pending.length,
  };

  const capacity = campaign.dailyQuota - blockedToday;
  if (capacity <= 0 || pending.length === 0 || blockEndUtc.getTime() - now.getTime() < MIN_WORK_WINDOW_MS) {
    return summary;
  }

  const candidates: CandidateRoom<(typeof pending)[number]>[] = [];
  for (const entry of pending) {
    const eligibility = classifyRoom({
      mewsResourceId: entry.room.mewsResourceId,
      roomState: entry.room.state,
      dayStartUtc,
      dayEndUtc,
      reservationsByRoom: ctx.reservationsByRoom,
      blocksByRoom: ctx.blocksByRoom,
    });
    if (eligibility.kind === "ineligible") continue;
    if (eligibility.kind === "departure") {
      const freeFrom = Math.max(eligibility.freeFromUtc.getTime(), blockStartUtc.getTime());
      if (blockEndUtc.getTime() - freeFrom < MIN_WORK_WINDOW_MS) continue;
    }
    candidates.push({ room: entry, eligibility, floor: entry.room.floor, name: entry.room.name });
  }

  const sorted = sortCandidates(candidates);
  if (sorted.length === 0) return summary;

  const client = mewsClientForHotel(hotel);

  // Blocks are created one room at a time: resourceBlocks/add is atomic per
  // request and rejects the whole batch with 403 if any single space turns out
  // to be occupied (conflicts our reservation snapshot can't always see).
  // A refused room simply stays pending and the next candidate is tried.
  for (const c of sorted) {
    if (summary.blockedRooms.length >= capacity) break;
    const start =
      c.eligibility.kind === "departure"
        ? new Date(Math.max(c.eligibility.freeFromUtc.getTime(), blockStartUtc.getTime()))
        : blockStartUtc;

    let block;
    try {
      [block] = await client.addResourceBlocks([
        {
          ResourceId: c.room.room.mewsResourceId,
          Type: "InternalUse",
          StartUtc: start.toISOString(),
          EndUtc: blockEndUtc.toISOString(),
          Name: `🔧 ${campaign.name}`,
          Notes: `Maintenance Geek — ${campaign.taskDescription}`,
        },
      ]);
    } catch (err) {
      console.warn(`Mews refused block for room ${c.room.room.name}; trying next candidate.`, err);
      continue;
    }
    if (!block) continue;

    await db
      .update(campaignRooms)
      .set({ status: "blocked", blockedForDate: today })
      .where(eq(campaignRooms.id, c.room.campaignRoom.id));
    await db.insert(mewsBlocks).values({
      hotelId: hotel.id,
      campaignRoomId: c.room.campaignRoom.id,
      mewsBlockId: block.Id,
      startUtc: new Date(block.StartUtc),
      endUtc: new Date(block.EndUtc),
    });
    // Exclude from later campaigns in the same run.
    ctx.blocksByRoom.set(c.room.room.mewsResourceId, [block]);
    summary.blockedRooms.push({
      roomName: c.room.room.name,
      kind: c.eligibility.kind,
      startUtc: block.StartUtc,
      endUtc: block.EndUtc,
    });
  }
  summary.pendingLeft = pending.length - summary.blockedRooms.length;
  return summary;
}
