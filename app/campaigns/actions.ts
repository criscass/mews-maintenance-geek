"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { hotels } from "@/db/schema";
import {
  activateCampaign,
  archiveCampaign,
  createCampaign,
  pauseCampaign,
} from "@/lib/campaigns";
import { runPickerForHotel } from "@/lib/picker/run";
import { runCleanup } from "@/lib/picker/cleanup";
import { markRoomDone, skipRoom } from "@/lib/work";

// NOTE: no auth yet (Phase 3) — these actions are open on localhost only.

export async function createCampaignAction(formData: FormData) {
  const scopeFloorsRaw = String(formData.get("scopeFloors") ?? "").trim();
  const recurrenceRaw = String(formData.get("recurrenceMonths") ?? "").trim();

  const { campaign } = await createCampaign({
    hotelId: String(formData.get("hotelId")),
    name: String(formData.get("name")).trim(),
    taskDescription: String(formData.get("taskDescription")).trim(),
    dailyQuota: Number(formData.get("dailyQuota")) || undefined,
    blockStart: String(formData.get("blockStart")) || undefined,
    blockEnd: String(formData.get("blockEnd")) || undefined,
    scopeFloors: scopeFloorsRaw ? scopeFloorsRaw.split(",").map((s) => s.trim()) : null,
    recurrenceMonths: recurrenceRaw ? Number(recurrenceRaw) : null,
  });

  revalidatePath("/campaigns");
  redirect(`/campaigns/${campaign.id}`);
}

export async function activateCampaignAction(formData: FormData) {
  await activateCampaign(String(formData.get("campaignId")));
  revalidatePath("/campaigns");
}

export async function pauseCampaignAction(formData: FormData) {
  await pauseCampaign(String(formData.get("campaignId")));
  revalidatePath("/campaigns");
}

export async function archiveCampaignAction(formData: FormData) {
  await archiveCampaign(String(formData.get("campaignId")));
  revalidatePath("/campaigns");
  redirect("/campaigns");
}

/** Manual trigger for testing — the daily cron does this in production. */
export async function runPickerNowAction(formData: FormData) {
  const hotelId = String(formData.get("hotelId"));
  const [hotel] = await db.select().from(hotels).where(eq(hotels.id, hotelId));
  if (!hotel) throw new Error("Hotel not found");
  await runPickerForHotel(hotel);
  revalidatePath("/campaigns");
}

export async function runCleanupNowAction() {
  await runCleanup();
  revalidatePath("/campaigns");
}

export async function markDoneAction(formData: FormData) {
  await markRoomDone({
    campaignRoomId: String(formData.get("campaignRoomId")),
    notes: String(formData.get("notes") ?? "").trim() || null,
  });
  revalidatePath("/campaigns");
}

export async function skipRoomAction(formData: FormData) {
  await skipRoom({
    campaignRoomId: String(formData.get("campaignRoomId")),
    reason: String(formData.get("reason") ?? "").trim() || null,
  });
  revalidatePath("/campaigns");
}
