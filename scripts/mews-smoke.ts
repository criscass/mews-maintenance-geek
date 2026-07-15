/**
 * Smoke test against the public Mews demo environment.
 * Run: npx tsx scripts/mews-smoke.ts [--write]
 *
 * Default demo tokens are published by Mews (docs.mews.com/connector-api/guidelines/environments)
 * and contain no real data. Override via MEWS_* env vars.
 * --write additionally creates one InternalUse block on the first room and deletes it.
 */
import "dotenv/config";
import { MewsClient } from "../lib/mews/client";

const client = new MewsClient({
  platformAddress: process.env.MEWS_PLATFORM_ADDRESS ?? "https://api.mews-demo.com",
  clientToken:
    process.env.MEWS_CLIENT_TOKEN ??
    "E0D439EE522F44368DC78E1BFB03710C-D24FB11DBE31D4621C4817E028D9E1D",
  accessToken:
    process.env.MEWS_ACCESS_TOKEN ??
    "C66EF7B239D24632943D115EDE9CB810-EA00F8FD8294692C940F6B5A8F9453D",
});

async function main() {
  const config = await client.getConfiguration();
  console.log(`Enterprise: ${config.Enterprise.Name} (${config.Enterprise.TimeZoneIdentifier})`);

  const { AllResources, ResourceCategories, ResourceCategoryAssignments } =
    await client.getResources();
  const spaces = AllResources.filter((r) => r.Data?.Discriminator === "Space" && r.IsActive);
  console.log(`\nResources: ${AllResources.length} total, ${spaces.length} active spaces`);
  console.log(`Categories: ${ResourceCategories?.length ?? 0}, assignments: ${ResourceCategoryAssignments?.length ?? 0}`);
  for (const room of spaces.slice(0, 5)) {
    console.log(
      `  ${room.Name}  state=${room.State}  floor=${room.Data?.Value?.FloorNumber ?? "?"}`,
    );
  }

  const now = new Date();
  const dayStart = new Date(now); dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart); dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);
  const interval = { StartUtc: dayStart.toISOString(), EndUtc: dayEnd.toISOString() };

  const reservations = await client.getReservations(interval);
  const occupiedRoomIds = new Set(
    reservations.filter((r) => r.AssignedResourceId).map((r) => r.AssignedResourceId),
  );
  console.log(`\nReservations colliding with today: ${reservations.length} (${occupiedRoomIds.size} rooms)`);

  const blocks = await client.getResourceBlocks(interval);
  console.log(`Active resource blocks today: ${blocks.length}`);

  if (process.argv.includes("--write")) {
    const target = spaces[0];
    if (!target) throw new Error("No space resource found to test block creation");
    const start = new Date(now.getTime() + 60 * 60 * 1000);
    const end = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    console.log(`\n[write] Creating InternalUse block on "${target.Name}"...`);
    const created = await client.addResourceBlocks([
      {
        ResourceId: target.Id,
        Type: "InternalUse",
        StartUtc: start.toISOString(),
        EndUtc: end.toISOString(),
        Name: "MaintenanceGeek smoke test",
        Notes: "Created by smoke test, deleted immediately.",
      },
    ]);
    console.log(`[write] Created block ${created[0]?.Id}`);
    await client.deleteResourceBlocks(created.map((b) => b.Id));
    console.log("[write] Deleted block — write path OK");
  }

  console.log("\nSmoke test passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
