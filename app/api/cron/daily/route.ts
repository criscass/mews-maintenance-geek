import { runDailyPicker } from "@/lib/picker/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const results = await runDailyPicker();
    return Response.json({ ok: true, results });
  } catch (err) {
    console.error("Daily picker failed:", err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
