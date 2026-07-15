"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { hotels } from "@/db/schema";
import { requireRole, requireUser } from "@/lib/auth/dal";
import {
  activateCampaign,
  archiveCampaign,
  createCampaign,
  deleteCampaign,
  pauseCampaign,
  updateCampaign,
} from "@/lib/campaigns";
import { runPickerForHotel } from "@/lib/picker/run";
import { runCleanup } from "@/lib/picker/cleanup";
import { markRoomDone, skipRoom } from "@/lib/work";

export async function createCampaignAction(formData: FormData) {
  const user = await requireRole("power_user");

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
    createdBy: user.id,
  });

  revalidatePath("/campaigns");
  redirect(`/campaigns/${campaign.id}`);
}

export async function updateCampaignAction(formData: FormData) {
  await requireRole("power_user");

  const campaignId = String(formData.get("campaignId"));
  const scopeFloorsRaw = String(formData.get("scopeFloors") ?? "").trim();
  const recurrenceRaw = String(formData.get("recurrenceMonths") ?? "").trim();

  await updateCampaign(campaignId, {
    name: String(formData.get("name")).trim(),
    taskDescription: String(formData.get("taskDescription")).trim(),
    dailyQuota: Number(formData.get("dailyQuota")),
    blockStart: String(formData.get("blockStart")),
    blockEnd: String(formData.get("blockEnd")),
    scopeFloors: scopeFloorsRaw ? scopeFloorsRaw.split(",").map((s) => s.trim()) : null,
    recurrenceMonths: recurrenceRaw ? Number(recurrenceRaw) : null,
  });

  revalidatePath("/campaigns");
  revalidatePath(`/campaigns/${campaignId}`);
  redirect(`/campaigns/${campaignId}`);
}

export async function deleteCampaignAction(formData: FormData) {
  await requireRole("power_user");

  await deleteCampaign(String(formData.get("campaignId")));
  revalidatePath("/campaigns");
  redirect("/campaigns");
}

export async function activateCampaignAction(formData: FormData) {
  await requireRole("power_user");

  await activateCampaign(String(formData.get("campaignId")));
  revalidatePath("/campaigns");
}

export async function pauseCampaignAction(formData: FormData) {
  await requireRole("power_user");

  await pauseCampaign(String(formData.get("campaignId")));
  revalidatePath("/campaigns");
}

export async function archiveCampaignAction(formData: FormData) {
  await requireRole("power_user");

  await archiveCampaign(String(formData.get("campaignId")));
  revalidatePath("/campaigns");
  redirect("/campaigns");
}

/** Manual trigger for testing; the daily cron does this in production. */
export async function runPickerNowAction(formData: FormData) {
  await requireUser();

  const hotelId = String(formData.get("hotelId"));
  const [hotel] = await db.select().from(hotels).where(eq(hotels.id, hotelId));
  if (!hotel) throw new Error("Hotel not found");
  await runPickerForHotel(hotel);
  revalidatePath("/campaigns");
}

export async function runCleanupNowAction() {
  await requireRole("admin");

  await runCleanup();
  revalidatePath("/campaigns");
}

export async function markDoneAction(formData: FormData) {
  const user = await requireUser();

  await markRoomDone({
    campaignRoomId: String(formData.get("campaignRoomId")),
    userId: user.id,
    notes: String(formData.get("notes") ?? "").trim() || null,
  });
  revalidatePath("/campaigns");
}

export async function skipRoomAction(formData: FormData) {
  await requireUser();

  await skipRoom({
    campaignRoomId: String(formData.get("campaignRoomId")),
    reason: String(formData.get("reason") ?? "").trim() || null,
  });
  revalidatePath("/campaigns");
}
