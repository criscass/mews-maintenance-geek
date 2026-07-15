import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { campaignRooms, campaigns, maintenanceLog, rooms } from "@/db/schema";
import { completeFinishedCampaigns } from "@/lib/campaigns";

/**
 * Mark a campaign room as done: append to maintenance history and
 * complete the campaign if it was the last open room.
 */
export async function markRoomDone(input: {
  campaignRoomId: string;
  userId?: string | null;
  notes?: string | null;
}): Promise<void> {
  const [entry] = await db
    .select({ campaignRoom: campaignRooms, campaign: campaigns, room: rooms })
    .from(campaignRooms)
    .innerJoin(campaigns, eq(campaignRooms.campaignId, campaigns.id))
    .innerJoin(rooms, eq(campaignRooms.roomId, rooms.id))
    .where(eq(campaignRooms.id, input.campaignRoomId));
  if (!entry) throw new Error(`Campaign room ${input.campaignRoomId} not found`);
  if (entry.campaignRoom.status === "done") return; // already done — idempotent

  await db
    .update(campaignRooms)
    .set({
      status: "done",
      doneBy: input.userId ?? null,
      doneAt: sql`now()`,
      notes: input.notes ?? null,
    })
    .where(eq(campaignRooms.id, input.campaignRoomId));

  await db.insert(maintenanceLog).values({
    hotelId: entry.campaign.hotelId,
    roomId: entry.room.id,
    campaignId: entry.campaign.id,
    campaignRoomId: entry.campaignRoom.id,
    title: entry.campaign.name,
    notes: input.notes ?? entry.campaign.taskDescription,
    performedBy: input.userId ?? null,
  });

  await completeFinishedCampaigns(entry.campaign.hotelId);
}

/** Ad-hoc history entry outside any campaign (e.g. one-off repair). */
export async function logAdHocWork(input: {
  hotelId: string;
  roomId: string;
  title: string;
  notes?: string | null;
  userId?: string | null;
}): Promise<void> {
  await db.insert(maintenanceLog).values({
    hotelId: input.hotelId,
    roomId: input.roomId,
    title: input.title,
    notes: input.notes ?? null,
    performedBy: input.userId ?? null,
  });
}
