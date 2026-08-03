# GovCon Finance

A lightweight, DCAA-aware accounting app for government contractors — the accounting/timekeeping half of what
[GovCon Builders](https://github.com/hunnybuns-games/govcon-blog) needs, without the weight of Unanet or the
GovCon-blindness of QuickBooks.

Single Cloudflare Worker: a [Hono](https://hono.dev) API + a React SPA, backed by D1. No separate backend host,
no ORM, no build pipeline beyond Vite.

## Why not just QuickBooks or Unanet

- **QuickBooks** doesn't know what a contract is. It can't track direct vs. indirect labor per contract, doesn't
  support indirect rate pools (fringe/overhead/G&A), and can't produce the cost data DCAA-compliant accounting
  requires from day one.
- **Unanet** (and similar) solve that, but are heavyweight, expensive, and built for contractors far bigger than
  a two-person shop.

This app covers the specific GovCon-shaped gap: timekeeping with direct/indirect labor distinction per contract,
indirect rate burden, ODC (expense) tracking, and invoice generation from approved time and expenses — nothing else.

## Stack

- **Worker**: [Hono](https://hono.dev) on Cloudflare Workers, [D1](https://developers.cloudflare.com/d1/) (SQLite)
- **Frontend**: React 18 + React Router, built with Vite, deployed as static assets from the same Worker via
  [`@cloudflare/vite-plugin`](https://developers.cloudflare.com/workers/vite-plugin/)
- **Styling**: Tailwind CSS v4
- **Auth**: cookie-based sessions, PBKDF2-hashed passwords (Web Crypto, no external auth service)

## Data model

- `contracts` — the unit everything else is tracked against (FFP / T&M / CPFF / CPIF)
- `employees` — salaried or hourly, each with a labor category and a `pay_period` (weekly/biweekly) that sets
  how long their timesheets run. Optionally linked to a `users` login via `user_id`
- `users` / `sessions` — login accounts (`admin` / `manager` / `employee` roles) and cookie sessions
- `timesheets` / `timesheet_entries` — one timesheet per employee per period (7 or 14 days, snapshotted from the
  employee's `pay_period` at creation so a later cadence change doesn't reshape existing timesheets), with daily
  entries. Each entry is either charged **direct** to a contract or logged as **indirect** time (overhead, G&A,
  PTO, holiday, sick, BD) — DCAA total-time-accounting, not just "billable hours"
- `indirect_rate_pools` — provisional fringe / overhead / G&A rates by fiscal year, used to burden labor
- `expenses` — ODCs (travel, materials, subcontractor, equipment) tied to a contract, billable or not
- `invoices` / `invoice_line_items` — generated from **approved** timesheets and **approved, billable** expenses
  in a date range; line items are a snapshot so a sent invoice doesn't change if rates change later
- `push_subscriptions` — Web Push subscriptions for the daily timesheet reminder

Money is stored in integer cents in D1 to avoid float drift; the API converts to/from dollars at the boundary.

Deleting a contract or employee that already has timesheets, expenses, or invoices against it is blocked (foreign
key `RESTRICT`, surfaced as a 409 with an explanation) rather than cascading — an already-invoiced timekeeping
record can never be silently wiped out by deleting the employee or contract it belongs to. Deactivate instead
(`status: inactive` / `closed`); only genuinely history-free records can be deleted.

## Roles & permissions

Three roles: `admin`, `manager`, `employee`.

- **Employees** log in, see and edit only their own timesheet, add daily entries against any active contract,
  and submit for approval. They cannot see other employees' hours, cannot approve anything, and cannot create,
  edit, or delete contracts, employees, expenses, rate pools, or invoices (enforced server-side, not just hidden
  in the nav).
- **Managers/admins** see a team-status table (everyone's current-period status and hours at a glance), can
  approve or send back submitted timesheets, and have full read/write access everywhere else. Only **admins**
  can provision a login for an employee (Employees page → "Set up login") — there's no email delivery yet, so
  the temporary password has to be shared with them directly.

## Timesheet reminders (push notifications)

Employees can opt in under Settings to a browser push notification on weekdays if they haven't logged any hours
yet by a time they choose. It's a payload-less Web Push (VAPID-signed, no `aes128gcm` body encryption needed
since the service worker just shows a fixed message) sent by an hourly Cron Trigger
(`src/worker/lib/reminders.ts`) that checks who's opted in, whose local reminder hour matches the current UTC
hour, and who hasn't logged anything for today yet.

A dev-only VAPID keypair is committed (`wrangler.jsonc` for the public key, `.dev.vars` for the private key) so
push works out of the box locally — it's never used against a real push service in production. Before deploying:

```sh
node -e "
const crypto = require('crypto');
const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pubDer = publicKey.export({ type: 'spki', format: 'der' });
const b64url = (b) => b.toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
console.log('VAPID_PUBLIC_KEY=' + b64url(pubDer.subarray(pubDer.length - 65)));
console.log('VAPID_PRIVATE_KEY_JWK=' + JSON.stringify(privateKey.export({ format: 'jwk' })));
"
```

Put `VAPID_PUBLIC_KEY` in `wrangler.jsonc`'s `vars`, and set the private key as a real secret:
`npx wrangler secret put VAPID_PRIVATE_KEY_JWK`.

## Local development

```sh
npm install
npm run db:migrate:local   # creates local D1 schema
npm run db:seed:local      # demo contract, employees, timesheet, expense
npm run dev                # vite dev, worker + assets on one port
```

Seeded logins (both `ChangeMe123!` — change before any real deployment):

- `admin@govconbuilders.com` — admin
- `keenan@govconbuilders.com` — employee, biweekly cadence, no timesheet yet (good for trying the employee flow)

## Deploying

1. `npx wrangler d1 create govcon-finance-db` and paste the returned `database_id` into `wrangler.jsonc`
   (currently a placeholder).
2. `npm run db:migrate:remote` to apply the schema to the real D1 database.
3. `npm run deploy` (builds, then `wrangler deploy`).

The existing `govcon-finance-app` Worker in the Cloudflare dashboard was failing to build because this repo had
no commits to clone — that's resolved now that there's actually a `main`/build to point it at.

## Known accepted risk

`npm audit` flags `react-router-dom@6.30.4` for two moderate advisories (open redirect via `<Link>`/`useNavigate`,
and an SSR-hydration constructor-injection issue). Both require either SSR or attacker-controlled route/redirect
strings; this app is a client-only SPA with hardcoded navigation targets, so neither applies. The alternative —
upgrading to `react-router-dom@7.18.2` — trades these for a *high*-severity RSC-mode CSRF advisory in the
`react-router` core it depends on, which is a strictly worse trade for an app that uses neither SSR nor RSC.
Revisit when a patched release lands upstream.

## What's not here yet

- Fee application for CPFF/CPIF contracts (invoice generation currently burdens labor + ODCs but doesn't add fee)
- Multi-tenant / multi-company support (single company per deployment, by design, for now)
- File attachments for expense receipts
- Reading contracts, expenses, and invoices is open to any authenticated user including employees (only
  *writing* to them, and reading other employees' timesheets, is role-restricted) — fine for a same-company
  small team, worth tightening before this ever has more than one company's data in it
- The reminder hour is computed once from the browser's timezone offset at the moment it's set and doesn't
  auto-adjust for a later DST change
- No email delivery for the "set up login" temp password — it's shown once and has to be shared manually
