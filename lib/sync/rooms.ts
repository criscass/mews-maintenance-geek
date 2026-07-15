import { eq, and, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { hotels, rooms } from "@/db/schema";
import { MewsClient } from "@/lib/mews/client";
import { decryptToken } from "@/lib/crypto";

export function mewsClientForHotel(hotel: typeof hotels.$inferSelect): MewsClient {
  return new MewsClient({
    platformAddress: process.env.MEWS_PLATFORM_ADDRESS ?? "https://api.mews.com",
    clientToken: process.env.MEWS_CLIENT_TOKEN!,
    accessToken: decryptToken(hotel.mewsAccessTokenEncrypted),
  });
}

export interface RoomSyncResult {
  hotelId: string;
  total: number;
  deactivated: number;
}

/**
 * Mirror Mews space resources into the rooms table for one hotel.
 * Upserts by (hotelId, mewsResourceId); rooms that disappeared from Mews
 * are marked inactive rather than deleted so history stays intact.
 */
export async function syncRooms(hotelId: string): Promise<RoomSyncResult> {
  const [hotel] = await db.select().from(hotels).where(eq(hotels.id, hotelId));
  if (!hotel) throw new Error(`Hotel ${hotelId} not found`);

  const client = mewsClientForHotel(hotel);
  const { AllResources, ResourceCategories, ResourceCategoryAssignments } =
    await client.getResources();

  const categoryNameById = new Map(
    (ResourceCategories ?? []).map((c) => [c.Id, Object.values(c.Names)[0] ?? null]),
  );
  const categoryIdByResource = new Map(
    (ResourceCategoryAssignments ?? [])
      .filter((a) => a.IsActive)
      .map((a) => [a.ResourceId, a.CategoryId]),
  );

  const spaces = AllResources.filter((r) => r.Data?.Discriminator === "Space" && r.IsActive);
  const now = new Date();

  for (const space of spaces) {
    const categoryId = categoryIdByResource.get(space.Id) ?? null;
    const values = {
      hotelId,
      mewsResourceId: space.Id,
      name: space.Name,
      floor: space.Data?.Value?.FloorNumber ?? null,
      categoryId,
      categoryName: categoryId ? (categoryNameById.get(categoryId) ?? null) : null,
      state: space.State,
      isActive: true,
      lastSyncedAt: now,
    };
    await db
      .insert(rooms)
      .values(values)
      .onConflictDoUpdate({
        target: [rooms.hotelId, rooms.mewsResourceId],
        set: values,
      });
  }

  // Deactivate rooms no longer present in Mews.
  const seenIds = spaces.map((s) => s.Id);
  const deactivated = seenIds.length
    ? await db
        .update(rooms)
        .set({ isActive: false })
        .where(and(eq(rooms.hotelId, hotelId), notInArray(rooms.mewsResourceId, seenIds)))
        .returning({ id: rooms.id })
    : [];

  return { hotelId, total: spaces.length, deactivated: deactivated.length };
}
