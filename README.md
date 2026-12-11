# Maa Jagdamba PG — Information Collection Portal

Temporary PG building, room, photo, and video collection portal.
Owners open the shared link without creating accounts, submit each PG building and its rooms, and our internal team exports everything from `/admin`.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · Supabase Storage (private `pg-collection` bucket) · Zod · JSZip · Google Maps JS API (optional).

---

## 1. Environment Variables

Copy `.env.example` to `.env.local` (never commit `.env.local`):

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Server & Browser | Supabase project URL (used for direct signed upload URLs) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server only** | Reads/writes `submissions/<pg-id>.json` and signs single-use upload/download URLs in private bucket `pg-collection` |
| `ADMIN_ACCESS_PASSWORD` | **Server only** | Password required to sign in at `/admin/login` |
| `APP_SESSION_SECRET` | **Server only** | Secret (32+ chars) for signing the HTTP-only `mj_admin_session` cookie |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Optional (Browser) | Enables the interactive Google Maps + Places location picker; if omitted, manual address entry still works |
| `NEXT_PUBLIC_APP_URL` | Optional | Public app URL (default `http://localhost:3000`) |
| `NEXT_PUBLIC_MAX_IMAGE_MB` | Optional | Max photo size in MB (default `15`) |
| `NEXT_PUBLIC_MAX_VIDEO_MB` | Optional | Max video size in MB (default `50`, matching Supabase Free plan's 50 MiB limit) |

---

## 2. Storage & Security Architecture

- **Private bucket (`pg-collection`):** Automatically initialized on first request (or via `supabase/migrations/20260101000007_pg_collection_bucket.sql`) with `public = false` and `52428800` bytes (50 MiB) max file size.
  - `submissions/<pg-id>.json` — PG building info, Google Maps location, common facilities, room details, and SHA-256 hash of the per-PG capability `editToken`.
  - `media/<pg-id>/<room-id>/<media-id>.<ext>` — Original unaltered photos (`.jpg`, `.png`, `.webp`) and optional room video (`.mp4`, `.mov`, `.webm`, max 60 seconds).
- **No Supabase Auth / No public listing:** Public users receive a per-PG capability token (`?token=...`) and cannot enumerate other PGs or access `SUPABASE_SERVICE_ROLE_KEY`. Uploads go directly to single-use signed upload URLs issued by `/api/uploads/sign`.
- **Admin protection:** `/admin`, `/admin/pg/[id]`, and all `/api/admin/**` endpoints verify an HMAC-SHA256 signed HTTP-only cookie (`mj_admin_session`).
- **Legacy migrations:** `supabase/migrations/20260101000001` through `000006` from the earlier phase are preserved on disk without dropping existing remote tables or objects.

---

## 3. Running Locally

```bash
npm ci
npm run dev          # http://localhost:3000 (public) · http://localhost:3000/admin (admin)
```

## 4. Verification Commands

```bash
npm run typecheck
npm run lint
npm test
node --env-file=.env.local ./node_modules/vitest/vitest.mjs run --config vitest.integration.config.mts
npm run build
```
