# BalkanExpatHub — Supabase integration

Next.js 15 (App Router) + Supabase (Postgres, Auth, RLS) + Resend.

## Setup (≈15 minutes)

1. **Install:** `npm install`, then `cp .env.example .env.local` and fill it in.
2. **Database:** run `supabase/migrations/20261129000000_init.sql` in the Supabase SQL editor
   (or `supabase db push`).
3. **Supabase → Authentication → Sign In / Providers**
   - Turn **off** "Allow new users to sign up". Accounts are only ever created by the server
     (Beta 30 / invites), never by the public.
   - Email → **Email OTP expiration**: set to `86400` (24 h). Magic-link tokens use this lifetime.
4. **Resend:** verify your sending domain, create an API key, set `RESEND_API_KEY` and `RESEND_FROM`.
5. **First super admin:** submit your own email on the landing page (or use *Authentication → Add user*),
   open the magic link once, then in the SQL editor:
   ```sql
   update public.profiles set role = 'super_admin', plan_status = 'vip_free' where email = 'you@example.com';
   ```
   Roles are deliberately **not** changeable from the app — only via SQL.
6. `npm run dev` → landing page `/`, admin at `/admin`.

## What was built

| Piece | Where |
|---|---|
| Schema, RLS, triggers, RPCs | `supabase/migrations/…_init.sql` |
| Beta 30 signup API | `src/app/api/beta/signup/route.ts` |
| Magic-link confirm (scanner-safe) | `src/app/onboarding/confirm`, `src/app/auth/confirm` |
| Admin invite links → `/join?token=…` | `src/app/join`, `src/app/api/invites/redeem` |
| Passwordless sign-in for members | `src/app/login`, `src/app/api/auth/login` |
| Super Admin dashboard | `src/app/admin`, `src/components/admin/*` |
| SQL tests (RLS, escalation, cap, invites) | `supabase/tests/run.sh` |

### Tables (all with RLS enabled)
`profiles`, `entities`, `invites` as specified, plus `entity_income` (feeds the turnover calculation),
`waitlist`, `admin_audit_log`, and single-row `app_config` (Beta cap = 30, VAT threshold).

### Beta 30 flow
1. Email submitted → `claim_beta_slot()` runs in Postgres under an advisory lock.
2. Seats in use = `beta_free` profiles **+ unexpired, unredeemed `beta_free` invites**, so a burst of
   signups cannot over-issue. `< 30` → invite created; otherwise → waitlist (+ confirmation email).
3. Granted → auth user is created with `generateLink`; a DB trigger builds the profile with
   `beta_free` from the invite. The magic link is emailed through **Resend** (Supabase sends nothing).
4. If link generation fails the reserved seat is released. If only the email fails, resubmitting the
   same address re-sends a link.

### Security model
- `anon` has no table access. Users can `UPDATE` exactly one column: `profiles.full_name`
  (column-level GRANT + RLS + a guard trigger).
- Plan changes, invites and revocations only happen via `SECURITY DEFINER` functions that re-check
  `is_super_admin()` from the caller's JWT. Server actions are therefore not the only gate.
- `/admin` is checked in middleware (404 for non-admins), in the layout, and in every RPC.
- Invite tokens: 256-bit random, **only the SHA-256 hash is stored** (column `token_hash`), shown once.
  An invite link never logs anyone in by itself — it emails a sign-in link to the invited address.
- Magic links land on a page with a POST button, so email scanners can't consume them.
- Suspending a user also bans them in Supabase Auth. You can't change your own plan or another
  super admin's. Every admin action is written to `admin_audit_log`.
- Super admins can **not** read users' entities or income (financial data is owner-only).

## Things to know

- **VAT threshold:** since 1 Jan 2026 Bulgaria's mandatory registration threshold is **€51,130 per
  calendar year** (it was a rolling 12 months until 2025). `entity_vat_status` returns the rolling
  12-month figure you asked for (drives the 80 % / 90 % / 100 % alerts, and is never lower than the
  calendar-year figure) **and** the calendar-year figure. The value lives in `app_config`; a 2027
  change has been proposed in parliament, so re-check it. This is not tax advice.
- **Not verified here:** package installs were blocked in the build sandbox, so `next build` was not
  run. The SQL was executed and tested on a real Postgres 16; the TypeScript was type-checked against
  stubs only. Run `npm install && npm run typecheck && npm run build` first.
- **Rate limiting** is in-memory per instance. On serverless, add Cloudflare Turnstile / Upstash in
  front of `/api/beta/signup` and `/api/auth/login`.
- No CSP header yet (needs nonces with Next); other security headers are set in `next.config.mjs`.
- Accountant ↔ client access (what `accountant` / `firm_admin` may see) is not modelled yet.
