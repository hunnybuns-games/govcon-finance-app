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
- `employees` — salaried or hourly, each with a labor category
- `timesheets` / `timesheet_entries` — weekly timesheets with daily entries. Each entry is either charged
  **direct** to a contract or logged as **indirect** time (overhead, G&A, PTO, holiday, sick, BD) — DCAA
  total-time-accounting, not just "billable hours"
- `indirect_rate_pools` — provisional fringe / overhead / G&A rates by fiscal year, used to burden labor
- `expenses` — ODCs (travel, materials, subcontractor, equipment) tied to a contract, billable or not
- `invoices` / `invoice_line_items` — generated from **approved** timesheets and **approved, billable** expenses
  in a date range; line items are a snapshot so a sent invoice doesn't change if rates change later

Money is stored in integer cents in D1 to avoid float drift; the API converts to/from dollars at the boundary.

## Local development

```sh
npm install
npm run db:migrate:local   # creates local D1 schema
npm run db:seed:local      # demo contract, employees, timesheet, expense
npm run dev                # vite dev, worker + assets on one port
```

Seeded login: `admin@govconbuilders.com` / `ChangeMe123!` — change this before any real deployment.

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
- Role-based restrictions beyond "admin/manager can approve, employee cannot" (not yet enforced on every route)
