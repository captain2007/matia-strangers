# Matia Strangers

Minimalist, international, anonymous random text chat built with **Next.js (App Router)**, **TypeScript (strict)**, **Tailwind CSS**, **Framer Motion**, and **Supabase** (PostgreSQL + RLS + Anonymous Auth + Realtime Broadcast & Presence).

## Features
- **Zero-account entry:** Supabase Anonymous Sign-Ins with session reuse to respect rate limits.
- **Race-condition-proof matching:** PL/pgSQL `join_queue_and_match` RPC using `FOR UPDATE SKIP LOCKED`, bidirectional skip cooldowns (3 min), bidirectional block checks, ban enforcement, and interest-first fallback matching.
- **Free-tier friendly Realtime:** Private Broadcast channels for messages/typing/disconnects, personal `user:<uid>` match wakeup backed by a 3s RPC poll fallback, and throttled Presence on `lobby:online`.
- **Resilient disconnect handling:** 10s heartbeats, `navigator.sendBeacon` on `pagehide`, and automatic cleanup of stale queue rows (`> 25s`) and orphaned rooms (`> 45s`).
- **Safety & Moderation:** Plain-text rendering only, 1,000-char limit, DB-backed rate limits (10 msgs/5s + duplicate spam check, 12 skips/min, 5 reports/10m), configurable profanity/phishing filter, and automatic 1-hour suspension when a user receives `>= 3` unique open reports in 24 hours.
- **Protected Admin Dashboard (`/admin`):** Email/password auth checking `app_metadata.role = 'admin'`, live metrics, resolve/dismiss reports, temp/perm bans, and audited transcript inspection strictly for reported rooms.

## 1. Supabase Setup
1. Create a new project in [Supabase](https://supabase.com).
2. In **Authentication → Providers**, enable **Anonymous Sign-Ins**.
3. Run the migration in `supabase/migrations/20261225000001_initial_schema.sql` via the Supabase SQL Editor or CLI:
   ```bash
   supabase db push
   ```
4. Create an admin user under **Authentication → Users**, then grant the `admin` role in `app_metadata`:
   ```sql
   UPDATE auth.users
      SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
    WHERE email = 'admin@yourdomain.com';
   ```

## 2. Environment Variables
Copy `.env.example` to `.env.local` and fill in your credentials:
```env
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
CRON_SECRET=
NEXT_PUBLIC_TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
```
> `TURNSTILE_SECRET_KEY` is optional; when unset, Turnstile verification in `/api/session` is bypassed cleanly.
> Never expose `SUPABASE_SERVICE_ROLE_KEY` to client components or `NEXT_PUBLIC_*` variables.

## 3. Local Development
```bash
npm install
npm run dev
```

## 4. Vercel Deployment
1. Push this repository to GitHub/GitLab and import it into Vercel.
2. Add the environment variables from `.env.example` in Vercel Project Settings.
3. Deploy. `vercel.json` automatically schedules `/api/cron/cleanup` every 5 minutes using `CRON_SECRET`.
