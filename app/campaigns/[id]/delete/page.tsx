import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { campaigns, hotels } from "@/db/schema";
import { requireRole } from "@/lib/auth/dal";
import { deleteCampaignAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function DeleteCampaignPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole("power_user");

  const { id } = await params;

  const [row] = await db
    .select({ campaign: campaigns, hotel: hotels })
    .from(campaigns)
    .innerJoin(hotels, eq(campaigns.hotelId, hotels.id))
    .where(eq(campaigns.id, id));
  if (!row) notFound();
  const { campaign, hotel } = row;

  return (
    <main className="mx-auto max-w-xl p-4 sm:p-8">
      <h1 className="mb-4 text-2xl font-bold">Delete campaign</h1>

      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
        <p className="font-semibold">This cannot be undone.</p>
        <p className="mt-2">
          Deleting <strong>{campaign.name}</strong> ({hotel.name}) will permanently remove the
          campaign and its room assignments, and release any rooms currently blocked in Mews for
          it. Past work already logged in the maintenance log is kept, but will no longer be
          linked to this campaign.
        </p>
        <p className="mt-2">
          If you just want to stop the campaign without losing it, use{" "}
          <strong>Archive</strong> instead.
        </p>
      </div>

      <div className="mt-6 flex gap-3">
        <form action={deleteCampaignAction}>
          <input type="hidden" name="campaignId" value={campaign.id} />
          <button
            type="submit"
            className="rounded-lg bg-red-600 px-4 py-2.5 font-medium text-white hover:bg-red-700"
          >
            Yes, permanently delete
          </button>
        </form>
        <Link
          href={`/campaigns/${campaign.id}`}
          className="rounded-lg border border-gray-300 px-4 py-2.5 font-medium hover:bg-gray-50 dark:border-gray-600 dark:hover:bg-gray-800"
        >
          Cancel
        </Link>
      </div>
    </main>
  );
}
