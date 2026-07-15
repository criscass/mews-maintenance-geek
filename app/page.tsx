import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { campaigns, hotels, rooms } from "@/db/schema";
import { requireUser } from "@/lib/auth/dal";

export const dynamic = "force-dynamic";

export default async function Home() {
  await requireUser();

  const hotelRows = await db
    .select({
      hotel: hotels,
      roomCount: sql<number>`count(distinct ${rooms.id})::int`,
      activeCampaigns: sql<number>`count(distinct ${campaigns.id}) filter (where ${campaigns.status} = 'active')::int`,
    })
    .from(hotels)
    .leftJoin(rooms, eq(rooms.hotelId, hotels.id))
    .leftJoin(campaigns, eq(campaigns.hotelId, hotels.id))
    .where(eq(hotels.isActive, true))
    .groupBy(hotels.id);

  return (
    <main className="mx-auto max-w-3xl p-4 sm:p-8">
      <h1 className="text-3xl font-bold">🔧 Maintenance Geek</h1>
      <p className="mt-1 text-gray-500">
        Recurring maintenance campaigns for your Mews hotels.
      </p>

      <div className="mt-8 space-y-3">
        {hotelRows.map(({ hotel, roomCount, activeCampaigns }) => (
          <div
            key={hotel.id}
            className="rounded-xl border border-gray-200 p-4 dark:border-gray-700"
          >
            <div className="font-semibold">{hotel.name}</div>
            <div className="text-sm text-gray-500">
              {roomCount} rooms · {activeCampaigns} active campaigns · {hotel.timezone}
            </div>
          </div>
        ))}
      </div>

      <Link
        href="/campaigns"
        className="mt-8 inline-block rounded-lg bg-blue-600 px-5 py-2.5 font-medium text-white hover:bg-blue-700"
      >
        Manage campaigns →
      </Link>
    </main>
  );
}
