import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { campaignRooms, campaigns, hotels, rooms } from "@/db/schema";
import { requireUser, roleAtLeast } from "@/lib/auth/dal";
import {
  activateCampaignAction,
  archiveCampaignAction,
  markDoneAction,
  pauseCampaignAction,
  runPickerNowAction,
  skipRoomAction,
} from "../actions";

export const dynamic = "force-dynamic";

const buttonClass =
  "rounded-lg px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50";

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
      blocked: sql<number>`count(*) filter (where status = 'blocked')::int`,
      done: sql<number>`count(*) filter (where status = 'done')::int`,
    })
    .from(campaignRooms)
    .where(eq(campaignRooms.campaignId, id));

  const blockedToday = await db
    .select({ campaignRoom: campaignRooms, room: rooms })
    .from(campaignRooms)
    .innerJoin(rooms, eq(campaignRooms.roomId, rooms.id))
    .where(and(eq(campaignRooms.campaignId, id), eq(campaignRooms.status, "blocked")))
    .orderBy(asc(rooms.floor), asc(rooms.name));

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
            ["Blocked", counts.blocked],
            ["Done", counts.done],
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
        {campaign.status === "active" && (
          <>
            {canManage && (
              <form action={pauseCampaignAction}>
                <input type="hidden" name="campaignId" value={campaign.id} />
                <button className={`${buttonClass} bg-yellow-600 hover:bg-yellow-700`}>Pause</button>
              </form>
            )}
            <form action={runPickerNowAction}>
              <input type="hidden" name="hotelId" value={hotel.id} />
              <button className={`${buttonClass} bg-blue-600 hover:bg-blue-700`}>
                Run picker now
              </button>
            </form>
          </>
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

      <h2 className="mt-8 mb-3 text-lg font-semibold">
        Blocked rooms ({blockedToday.length})
      </h2>
      {blockedToday.length === 0 ? (
        <p className="text-sm text-gray-500">
          None right now. The daily picker runs each morning, or use “Run picker now”.
        </p>
      ) : (
        <ul className="space-y-2">
          {blockedToday.map(({ campaignRoom, room }) => (
            <li
              key={campaignRoom.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700"
            >
              <div>
                <div className="font-semibold">Room {room.name}</div>
                <div className="text-xs text-gray-500">
                  Floor {room.floor ?? "?"} · {room.state ?? "unknown"}
                </div>
              </div>
              <div className="flex gap-2">
                <form action={markDoneAction}>
                  <input type="hidden" name="campaignRoomId" value={campaignRoom.id} />
                  <button className={`${buttonClass} bg-green-600 hover:bg-green-700`}>Done</button>
                </form>
                <form action={skipRoomAction}>
                  <input type="hidden" name="campaignRoomId" value={campaignRoom.id} />
                  <button className={`${buttonClass} bg-gray-500 hover:bg-gray-600`}>Skip</button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
