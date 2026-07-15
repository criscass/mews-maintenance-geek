import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { campaigns, hotels } from "@/db/schema";
import { requireRole } from "@/lib/auth/dal";
import { updateCampaignAction } from "../../actions";

export const dynamic = "force-dynamic";

const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900";

export default async function EditCampaignPage({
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
      <h1 className="mb-6 text-2xl font-bold">Edit campaign</h1>
      <form action={updateCampaignAction} className="space-y-4">
        <input type="hidden" name="campaignId" value={campaign.id} />

        <label className="block text-sm font-medium">
          Hotel
          <div className={`mt-1 ${inputClass} bg-gray-50 text-gray-500 dark:bg-gray-800`}>
            {hotel.name}
          </div>
        </label>

        <label className="block text-sm font-medium">
          Name
          <input
            name="name"
            required
            defaultValue={campaign.name}
            className={`mt-1 ${inputClass}`}
          />
        </label>

        <label className="block text-sm font-medium">
          Task description (shown to technicians and in Mews block notes)
          <textarea
            name="taskDescription"
            required
            rows={3}
            defaultValue={campaign.taskDescription}
            className={`mt-1 ${inputClass}`}
          />
        </label>

        <div className="grid grid-cols-3 gap-3">
          <label className="block text-sm font-medium">
            Rooms/day
            <input
              name="dailyQuota"
              type="number"
              min={1}
              defaultValue={campaign.dailyQuota}
              className={`mt-1 ${inputClass}`}
            />
          </label>
          <label className="block text-sm font-medium">
            From
            <input
              name="blockStart"
              type="time"
              defaultValue={campaign.blockStart.slice(0, 5)}
              className={`mt-1 ${inputClass}`}
            />
          </label>
          <label className="block text-sm font-medium">
            To
            <input
              name="blockEnd"
              type="time"
              defaultValue={campaign.blockEnd.slice(0, 5)}
              className={`mt-1 ${inputClass}`}
            />
          </label>
        </div>

        <label className="block text-sm font-medium">
          Floors (comma-separated, empty = all)
          <input
            name="scopeFloors"
            placeholder="1, 2, 3"
            defaultValue={campaign.scopeFloors?.join(", ") ?? ""}
            className={`mt-1 ${inputClass}`}
          />
        </label>

        <label className="block text-sm font-medium">
          Repeat every (months, empty = one-off)
          <input
            name="recurrenceMonths"
            type="number"
            min={1}
            defaultValue={campaign.recurrenceMonths ?? ""}
            className={`mt-1 ${inputClass}`}
          />
        </label>

        <button
          type="submit"
          className="w-full rounded-lg bg-blue-600 px-4 py-2.5 font-medium text-white hover:bg-blue-700"
        >
          Save changes
        </button>
      </form>
    </main>
  );
}
