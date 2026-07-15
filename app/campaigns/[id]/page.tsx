import Link from "next/link";
import { notFound } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { campaignRooms, campaigns, hotels } from "@/db/schema";
import { requireUser, roleAtLeast } from "@/lib/auth/dal";
import { getFreeRoomsForCampaign, type FreeRoom } from "@/lib/availability";
import {
  activateCampaignAction,
  archiveCampaignAction,
  markDoneAction,
  pauseCampaignAction,
} from "../actions";

export const dynamic = "force-dynamic";

const buttonClass =
  "rounded-lg px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50";

function freeFromLabel(freeRoom: FreeRoom, timezone: string): string {
  if (freeRoom.kind === "vacant" || !freeRoom.freeFromUtc) return "vacant all day";
  const hhmm = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(freeRoom.freeFromUtc);
  return `free after ${hhmm}`;
}

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireUser();
  const canManage = roleAtLeast(user, "power_user");

  const { id } = await params;

  const [row] = await db
    .select({ campaign: campaigns, hotel: hotels })
    .from(campaigns)
    .innerJoin(hotels, eq(campaigns.hotelId, hotels.id))
    .where(eq(campaigns.id, id));
  if (!row) notFound();
  const { campaign, hotel } = row;

  const [counts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      pending: sql<number>`count(*) filter (where status = 'pending')::int`,
      done: sql<number>`count(*) filter (where status = 'done')::int`,
    })
    .from(campaignRooms)
    .where(eq(campaignRooms.campaignId, id));

  const freeToday = campaign.status === "active" ? await getFreeRoomsForCampaign(hotel, campaign) : [];
  const shown = freeToday.slice(0, campaign.dailyQuota);
  const extra = freeToday.length - shown.length;

  return (
    <main className="mx-auto max-w-3xl p-4 sm:p-8">
      <Link href="/campaigns" className="text-sm text-blue-600 hover:underline">
        ← All campaigns
      </Link>

      <div className="mt-2 mb-1 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{campaign.name}</h1>
        <span className="rounded-full bg-gray-100 px-3 py-1 text-sm dark:bg-gray-800">
          {campaign.status}
        </span>
      </div>
      <p className="text-sm text-gray-500">
        {hotel.name} · {campaign.blockStart.slice(0, 5)}–{campaign.blockEnd.slice(0, 5)} ·{" "}
        {campaign.dailyQuota} rooms/day
        {campaign.recurrenceMonths ? ` · repeats every ${campaign.recurrenceMonths} months` : ""}
      </p>
      <p className="mt-2 text-sm">{campaign.taskDescription}</p>

      <div className="mt-4 grid grid-cols-4 gap-2 text-center">
        {(
          [
            ["Total", counts.total],
            ["Pending", counts.pending],
            ["Done", counts.done],
            ["Free today", freeToday.length],
          ] as const
        ).map(([label, n]) => (
          <div key={label} className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
            <div className="text-xl font-bold">{n}</div>
            <div className="text-xs text-gray-500">{label}</div>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {canManage && (campaign.status === "draft" || campaign.status === "paused") && (
          <form action={activateCampaignAction}>
            <input type="hidden" name="campaignId" value={campaign.id} />
            <button className={`${buttonClass} bg-green-600 hover:bg-green-700`}>Activate</button>
          </form>
        )}
        {canManage && campaign.status === "active" && (
          <form action={pauseCampaignAction}>
            <input type="hidden" name="campaignId" value={campaign.id} />
            <button className={`${buttonClass} bg-yellow-600 hover:bg-yellow-700`}>Pause</button>
          </form>
        )}
        {canManage && campaign.status !== "archived" && campaign.status !== "completed" && (
          <Link href={`/campaigns/${campaign.id}/edit`} className={`${buttonClass} bg-gray-500 hover:bg-gray-600`}>
            Edit
          </Link>
        )}
        {canManage && (
          <form action={archiveCampaignAction}>
            <input type="hidden" name="campaignId" value={campaign.id} />
            <button className={`${buttonClass} bg-gray-500 hover:bg-gray-600`}>Archive</button>
          </form>
        )}
        {canManage && (
          <Link
            href={`/campaigns/${campaign.id}/delete`}
            className={`${buttonClass} border border-red-600 bg-white !text-red-600 hover:bg-red-50 dark:bg-gray-900 dark:hover:bg-red-950`}
          >
            Delete
          </Link>
        )}
      </div>

      {campaign.status === "active" && (
        <>
          <h2 className="mt-8 mb-3 text-lg font-semibold">Free today ({freeToday.length})</h2>
          {shown.length === 0 ? (
            <p className="text-sm text-gray-500">
              No rooms are free right now — check back after checkouts.
            </p>
          ) : (
            <>
              <ul className="space-y-2">
                {shown.map((freeRoom) => (
                  <li
                    key={freeRoom.campaignRoomId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700"
                  >
                    <div>
                      <div className="font-semibold">Room {freeRoom.roomName}</div>
                      <div className="text-xs text-gray-500">
                        Floor {freeRoom.floor ?? "?"} · {freeFromLabel(freeRoom, hotel.timezone)}
                      </div>
                    </div>
                    <form action={markDoneAction}>
                      <input type="hidden" name="campaignRoomId" value={freeRoom.campaignRoomId} />
                      <button className={`${buttonClass} bg-green-600 hover:bg-green-700`}>Done</button>
                    </form>
                  </li>
                ))}
              </ul>
              {extra > 0 && (
                <p className="mt-2 text-sm text-gray-500">
                  …and {extra} more free {extra === 1 ? "room" : "rooms"} beyond today’s quota.
                </p>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
