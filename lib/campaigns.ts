import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { campaignRooms, campaigns, hotels, rooms } from "@/db/schema";

export interface CreateCampaignInput {
  hotelId: string;
  name: string;
  taskDescription: string;
  dailyQuota?: number;
  blockStart?: string; // "HH:MM"
  blockEnd?: string; // "HH:MM"
  scopeFloors?: string[] | null;
  scopeCategoryIds?: string[] | null;
  recurrenceMonths?: number | null;
  createdBy?: string | null;
  spawnedFromCampaignId?: string | null;
}

/** Create a campaign and expand its room scope into campaign_rooms. */
export async function createCampaign(input: CreateCampaignInput) {
  const [hotel] = await db.select().from(hotels).where(eq(hotels.id, input.hotelId));
  if (!hotel) throw new Error(`Hotel ${input.hotelId} not found`);

  const [campaign] = await db
    .insert(campaigns)
    .values({
      hotelId: input.hotelId,
      name: input.name,
      taskDescription: input.taskDescription,
      dailyQuota: input.dailyQuota ?? hotel.defaultDailyQuota,
      blockStart: input.blockStart ?? hotel.defaultBlockStart,
      blockEnd: input.blockEnd ?? hotel.defaultBlockEnd,
      scopeFloors: input.scopeFloors?.length ? input.scopeFloors : null,
      scopeCategoryIds: input.scopeCategoryIds?.length ? input.scopeCategoryIds : null,
      recurrenceMonths: input.recurrenceMonths ?? null,
      createdBy: input.createdBy ?? null,
      spawnedFromCampaignId: input.spawnedFromCampaignId ?? null,
    })
    .returning();

  const added = await expandCampaignScope(campaign.id);
  return { campaign, roomCount: added };
}

/**
 * Insert campaign_rooms for every in-scope active room not already present.
 * Safe to re-run (e.g. after a room sync finds new rooms mid-campaign).
 */
export async function expandCampaignScope(campaignId: string): Promise<number> {
  const [campaign] = await db.select().from(campaigns).where(eq(campaigns.id, campaignId));
  if (!campaign) throw new Error(`Campaign ${campaignId} not found`);

  const conditions = [eq(rooms.hotelId, campaign.hotelId), eq(rooms.isActive, true)];
  if (campaign.scopeFloors?.length) {
    conditions.push(inArray(rooms.floor, campaign.scopeFloors));
  }
  if (campaign.scopeCategoryIds?.length) {
    conditions.push(inArray(rooms.categoryId, campaign.scopeCategoryIds));
  }

  const inScope = await db
    .select({ id: rooms.id })
    .from(rooms)
    .where(and(...conditions));
  if (inScope.length === 0) return 0;

  const inserted = await db
    .insert(campaignRooms)
    .values(inScope.map((r) => ({ campaignId, roomId: r.id })))
    .onConflictDoNothing()
    .returning({ id: campaignRooms.id });
  return inserted.length;
}

export async function activateCampaign(campaignId: string) {
  await db
    .update(campaigns)
    .set({ status: "active", startedAt: sql`coalesce(${campaigns.startedAt}, now())` })
    .where(and(eq(campaigns.id, campaignId), inArray(campaigns.status, ["draft", "paused"])));
}

export async function pauseCampaign(campaignId: string) {
  await db
    .update(campaigns)
    .set({ status: "paused" })
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.status, "active")));
}

export async function archiveCampaign(campaignId: string) {
  await db
    .update(campaigns)
    .set({ status: "archived" })
    .where(eq(campaigns.id, campaignId));
}

/** Mark active campaigns with no pending/blocked rooms as completed. */
export async function completeFinishedCampaigns(hotelId?: string): Promise<string[]> {
  const open = db
    .select({ id: campaignRooms.campaignId })
    .from(campaignRooms)
    .where(inArray(campaignRooms.status, ["pending", "blocked"]));

  const completed = await db
    .update(campaigns)
    .set({ status: "completed", completedAt: sql`now()` })
    .where(
      and(
        eq(campaigns.status, "active"),
        sql`${campaigns.id} not in (${open})`,
        hotelId ? eq(campaigns.hotelId, hotelId) : undefined,
      ),
    )
    .returning({ id: campaigns.id, name: campaigns.name });
  return completed.map((c) => c.name);
}

/**
 * Re-spawn recurring campaigns whose interval has elapsed since completion
 * and that don't already have a successor. Successor starts as a fresh
 * active campaign with the same settings, linked via spawnedFromCampaignId.
 */
export async function spawnDueRecurrences(): Promise<string[]> {
  const due = await db
    .select()
    .from(campaigns)
    .where(
      and(
        eq(campaigns.status, "completed"),
        sql`${campaigns.recurrenceMonths} is not null`,
        sql`${campaigns.completedAt} + make_interval(months => ${campaigns.recurrenceMonths}) <= now()`,
        sql`not exists (select 1 from campaigns successor where successor.spawned_from_campaign_id = ${campaigns.id})`,
      ),
    );

  const spawned: string[] = [];
  for (const old of due) {
    const { campaign } = await createCampaign({
      hotelId: old.hotelId,
      name: old.name,
      taskDescription: old.taskDescription,
      dailyQuota: old.dailyQuota,
      blockStart: old.blockStart,
      blockEnd: old.blockEnd,
      scopeFloors: old.scopeFloors,
      scopeCategoryIds: old.scopeCategoryIds,
      recurrenceMonths: old.recurrenceMonths,
      spawnedFromCampaignId: old.id,
    });
    await activateCampaign(campaign.id);
    spawned.push(campaign.name);
  }
  return spawned;
}
