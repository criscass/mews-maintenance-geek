import { runCleanup } from "@/lib/picker/cleanup";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const result = await runCleanup();
    return Response.json({ ok: true, result });
  } catch (err) {
    console.error("Cleanup failed:", err);
    return Response.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
