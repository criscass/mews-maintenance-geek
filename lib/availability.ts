import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { campaignRooms, campaigns, hotels, rooms } from "@/db/schema";
import type { MewsReservation, MewsResourceBlock } from "@/lib/mews/types";
import { mewsClientForHotel } from "@/lib/sync/rooms";
import { localDateParts, localDayIntervalUtc, localTimeToUtc } from "@/lib/time";
import { classifyRoom, sortCandidates, type CandidateRoom } from "./picker/eligibility";

const MIN_WORK_WINDOW_MS = 30 * 60 * 1000;

export interface FreeRoom {
  campaignRoomId: string;
  roomName: string;
  floor: string | null;
  kind: "vacant" | "departure";
  /** For departures: UTC instant the room becomes free. */
  freeFromUtc: Date | null;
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

/**
 * Pending rooms of an active campaign that are free to work on today,
 * according to a live (read-only) look at Mews reservations and blocks.
 * Vacant rooms first, then departures, sorted by floor/room; departures
 * that free up with less than 30 minutes before the campaign's work-window
 * end are dropped.
 */
export async function getFreeRoomsForCampaign(
  hotel: typeof hotels.$inferSelect,
  campaign: typeof campaigns.$inferSelect,
  now = new Date(),
): Promise<FreeRoom[]> {
  const pending = await db
    .select({ campaignRoom: campaignRooms, room: rooms })
    .from(campaignRooms)
    .innerJoin(rooms, eq(campaignRooms.roomId, rooms.id))
    .where(
      and(
        eq(campaignRooms.campaignId, campaign.id),
        eq(campaignRooms.status, "pending"),
        eq(rooms.isActive, true),
      ),
    );
  if (pending.length === 0) return [];

  const dayParts = localDateParts(hotel.timezone, now);
  const { startUtc: dayStartUtc, endUtc: dayEndUtc } = localDayIntervalUtc(hotel.timezone, now);
  const blockEndUtc = localTimeToUtc(hotel.timezone, dayParts, campaign.blockEnd.slice(0, 5));

  const client = mewsClientForHotel(hotel);
  const interval = { StartUtc: dayStartUtc.toISOString(), EndUtc: dayEndUtc.toISOString() };
  const [reservations, blocks] = await Promise.all([
    client.getReservations(interval),
    client.getResourceBlocks(interval),
  ]);
  const reservationsByRoom = groupBy<MewsReservation>(reservations, (r) => r.AssignedResourceId);
  const blocksByRoom = groupBy<MewsResourceBlock>(blocks, (b) => b.AssignedResourceId);

  const candidates: CandidateRoom<(typeof pending)[number]>[] = [];
  for (const entry of pending) {
    const eligibility = classifyRoom({
      mewsResourceId: entry.room.mewsResourceId,
      roomState: entry.room.state,
      dayStartUtc,
      dayEndUtc,
      reservationsByRoom,
      blocksByRoom,
    });
    if (eligibility.kind === "ineligible") continue;
    if (
      eligibility.kind === "departure" &&
      blockEndUtc.getTime() - eligibility.freeFromUtc.getTime() < MIN_WORK_WINDOW_MS
    ) {
      continue;
    }
    candidates.push({ room: entry, eligibility, floor: entry.room.floor, name: entry.room.name });
  }

  return sortCandidates(candidates).map((c) => ({
    campaignRoomId: c.room.campaignRoom.id,
    roomName: c.room.room.name,
    floor: c.room.room.floor,
    kind: c.eligibility.kind,
    freeFromUtc: c.eligibility.kind === "departure" ? c.eligibility.freeFromUtc : null,
  }));
}
