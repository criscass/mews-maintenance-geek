# Mews Maintenance Geek

Recurring maintenance campaigns for hotels running [Mews](https://www.mews.com/) PMS.

Define a campaign (e.g. "clean AC prefilters, every 6 months, 4 rooms/day"), and each morning the app picks eligible rooms (vacant all day, or just checked out and still dirty), blocks them in Mews as **Internal use** before housekeeping arrives, gives technicians a mobile checklist, and keeps a permanent per-room maintenance history — the part Mews doesn't do.

## Stack

- Next.js (App Router, TypeScript) on Vercel
- Neon Postgres + Drizzle ORM
- Mews Connector API (`lib/mews/`) — one `ClientToken` for the app, one encrypted `AccessToken` per hotel
- Vercel Cron for the daily room picker

## Setup

1. `npm install`
2. Copy `.env.example` to `.env` and fill in:
   - `DATABASE_URL` — Neon connection string
   - `TOKEN_ENCRYPTION_KEY` — `openssl rand -hex 32`
   - Mews demo tokens are pre-filled (public sandbox, no real data)
3. `npm run db:push` — create tables in Neon
4. `npm run seed:demo` — seed the Mews demo hotel and sync its rooms
5. `npm run dev`

## Useful commands

| Command | What it does |
|---|---|
| `npm run mews:smoke` | Verify Mews API connectivity (no DB needed). `-- --write` also tests block create/delete. |
| `npm run db:push` | Push `db/schema.ts` to the database |
| `npm run db:studio` | Browse the database |
| `npm run seed:demo` | Seed demo hotel + sync rooms |

## Project layout

- `db/schema.ts` — hotels, users, rooms, campaigns, campaign_rooms, maintenance_log, mews_blocks
- `lib/mews/` — typed Connector API client (resources, reservations, resource blocks)
- `lib/sync/rooms.ts` — mirrors Mews rooms into the DB (upsert, deactivate missing)
- `lib/campaigns.ts` — campaign CRUD, scope expansion, completion, recurrence re-spawn
- `lib/picker/` — eligibility engine + daily picker + end-of-day cleanup/reconciliation
- `lib/work.ts` — done/skip flow and ad-hoc maintenance logging
- `lib/crypto.ts` — AES-256-GCM encryption for stored AccessTokens
- `app/campaigns/` — campaign UI (list, create, detail with done/skip)
- `app/api/cron/` — Vercel Cron endpoints (daily picker 04:30 UTC, cleanup 16:00 UTC; see `vercel.json`), guarded by `CRON_SECRET`
- `scripts/` — smoke test, demo seed, end-to-end picker test (`npx tsx scripts/test-picker.ts`)

## Mews API quirks (learned the hard way, verified against demo)

- `resourceBlocks/add` is **atomic per request**: one occupied room 403s the whole batch → the picker creates blocks one at a time and skips refused rooms.
- `getAll` reads are **eventually consistent** (~5 s): a block you just created won't appear immediately.
- Pagination `Cursor` can be non-null on the final page → stop when a page returns fewer than `Count` items.

## Production notes

- Never point demo tokens at `https://api.mews.com`; per-hotel production AccessTokens are created by a Mews admin at each property (Mews Operations → Marketplace) and stored encrypted in the `hotels` table.
- Mews rate limit: 200 requests / AccessToken / 30 s — the client retries on 429 with `Retry-After`.
