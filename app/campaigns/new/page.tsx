import { eq } from "drizzle-orm";
import { db } from "@/db";
import { hotels } from "@/db/schema";
import { requireRole } from "@/lib/auth/dal";
import { createCampaignAction } from "../actions";

export const dynamic = "force-dynamic";

const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm dark:border-gray-600 dark:bg-gray-900";

export default async function NewCampaignPage() {
  await requireRole("power_user");

  const hotelList = await db.select().from(hotels).where(eq(hotels.isActive, true));

  return (
    <main className="mx-auto max-w-xl p-4 sm:p-8">
      <h1 className="mb-6 text-2xl font-bold">New campaign</h1>
      <form action={createCampaignAction} className="space-y-4">
        <label className="block text-sm font-medium">
          Hotel
          <select name="hotelId" required className={`mt-1 ${inputClass}`}>
            {hotelList.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-sm font-medium">
          Name
          <input
            name="name"
            required
            placeholder="AC prefilter cleaning"
            className={`mt-1 ${inputClass}`}
          />
        </label>

        <label className="block text-sm font-medium">
          Task description (shown to technicians and in Mews block notes)
          <textarea
            name="taskDescription"
            required
            rows={3}
            placeholder="Open AC unit, remove prefilter, wash, dry, reinstall."
            className={`mt-1 ${inputClass}`}
          />
        </label>

        <div className="grid grid-cols-3 gap-3">
          <label className="block text-sm font-medium">
            Rooms/day
            <input name="dailyQuota" type="number" min={1} defaultValue={4} className={`mt-1 ${inputClass}`} />
          </label>
          <label className="block text-sm font-medium">
            From
            <input name="blockStart" type="time" defaultValue="09:30" className={`mt-1 ${inputClass}`} />
          </label>
          <label className="block text-sm font-medium">
            To
            <input name="blockEnd" type="time" defaultValue="13:00" className={`mt-1 ${inputClass}`} />
          </label>
        </div>

        <label className="block text-sm font-medium">
          Floors (comma-separated, empty = all)
          <input name="scopeFloors" placeholder="1, 2, 3" className={`mt-1 ${inputClass}`} />
        </label>

        <label className="block text-sm font-medium">
          Repeat every (months, empty = one-off)
          <input name="recurrenceMonths" type="number" min={1} placeholder="6" className={`mt-1 ${inputClass}`} />
        </label>

        <button
          type="submit"
          className="w-full rounded-lg bg-blue-600 px-4 py-2.5 font-medium text-white hover:bg-blue-700"
        >
          Create campaign
        </button>
      </form>
    </main>
  );
}
