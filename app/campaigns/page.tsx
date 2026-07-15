import Link from "next/link";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { campaignRooms, campaigns, hotels } from "@/db/schema";
import { requireUser, roleAtLeast } from "@/lib/auth/dal";

export const dynamic = "force-dynamic";

const statusColors: Record<string, string> = {
  draft: "bg-gray-200 text-gray-700",
  active: "bg-green-100 text-green-800",
  paused: "bg-yellow-100 text-yellow-800",
  completed: "bg-blue-100 text-blue-800",
  archived: "bg-gray-100 text-gray-500",
};

export default async function CampaignsPage() {
  const user = await requireUser();

  const rows = await db
    .select({
      campaign: campaigns,
      hotelName: hotels.name,
      total: sql<number>`count(${campaignRooms.id})::int`,
      done: sql<number>`count(*) filter (where ${campaignRooms.status} = 'done')::int`,
      blocked: sql<number>`count(*) filter (where ${campaignRooms.status} = 'blocked')::int`,
    })
    .from(campaigns)
    .innerJoin(hotels, eq(campaigns.hotelId, hotels.id))
    .leftJoin(campaignRooms, eq(campaignRooms.campaignId, campaigns.id))
    .groupBy(campaigns.id, hotels.name)
    .orderBy(desc(campaigns.createdAt));

  return (
    <main className="mx-auto max-w-3xl p-4 sm:p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Campaigns</h1>
        {roleAtLeast(user, "power_user") && (
          <Link
            href="/campaigns/new"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            + New campaign
          </Link>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-gray-500">No campaigns yet. Create your first one.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map(({ campaign, hotelName, total, done, blocked }) => (
            <li key={campaign.id}>
              <Link
                href={`/campaigns/${campaign.id}`}
                className="block rounded-xl border border-gray-200 p-4 hover:border-blue-400 dark:border-gray-700"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{campaign.name}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusColors[campaign.status]}`}
                  >
                    {campaign.status}
                  </span>
                </div>
                <div className="mt-1 text-sm text-gray-500">
                  {hotelName} · {done}/{total} rooms done
                  {blocked > 0 && ` · ${blocked} blocked today`}
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-gray-100 dark:bg-gray-800">
                  <div
                    className="h-full rounded bg-blue-500"
                    style={{ width: total ? `${(done / total) * 100}%` : "0%" }}
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
