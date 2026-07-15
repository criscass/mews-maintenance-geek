---
name: verify
description: How to run and drive Mews Maintenance Geek locally to verify changes end-to-end.
---

# Verifying Mews Maintenance Geek

## Launch
- `npm run dev` serves on port 3000. Check first — the user often already has it running (`lsof -i :3000`); dev hot-reloads, so an existing server serves your edited code.
- All config comes from `.env` at the repo root (DATABASE_URL, CRON_SECRET, NEON_AUTH_BASE_URL, MEWS_*). Mews points at the demo sandbox hotel (~1,484 rooms).

## Read-only DB checks
`psql` is not installed. Use neon from the repo (tagged-template calls only; neon_auth columns are camelCase and need quoting, e.g. `"userId"`):

```bash
npx tsx -e '
import "dotenv/config";
import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL!);
async function main() { console.log(await sql`select ...`); }
main();'
```

`npx tsx -e` compiles to CJS — no top-level await; wrap in `main()`.

## Auth: drive pages as a signed-in user with curl
1. Create a throwaway account (delete it afterwards!): POST `${NEON_AUTH_BASE_URL}/sign-up/email` with JSON `{email, name, password}` and header `Origin: http://localhost:3000`, then insert a matching row in `users` (id from `neon_auth."user"`) with the role you need.
2. Sign in through the app proxy to get cookies:
   `curl -c cookies.txt -H "Content-Type: application/json" -H "Origin: http://localhost:3000" -d '{"email":...,"password":...}' http://localhost:3000/api/auth/sign-in/email`
3. GET pages with `-b cookies.txt`.
4. Server actions (buttons) are progressively-enhanced forms: grep the page HTML for `$ACTION_ID_<hash>` next to the button you want, then
   `curl -b cookies.txt -H "Origin: http://localhost:3000" -X POST <page-url> -F '$ACTION_ID_<hash>=' -F 'fieldName=value'` (expect 200/303; 307→/auth/sign-in means the session check failed).
5. Cleanup: delete the throwaway from `maintenance_log`/`campaign_rooms` side effects, `users`, then `neon_auth."session"`, `"account"`, `"user"` (camelCase `"userId"`).

## Cron route
`curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/daily` — read-only Mews sync + campaign lifecycle. Wrong secret must give 401.

## Gotchas
- proxy.ts (Next 16 middleware) only guards GET navigations; POSTs rely on `requireUser()` in the action itself. Don't "fix" the middleware to run on POST — the Neon Auth middleware (@neondatabase/auth 0.4.2-beta) proxies the incoming method to its GET-only get-session endpoint, so running it on POST bounces every server action to the login page.
- The app must never write to Mews (trial-period decision, 2026-07): the Mews client deliberately has no add/delete methods. If a change needs them, that's a product decision, not a refactor.
