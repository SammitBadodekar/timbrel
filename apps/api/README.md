# Timbrel Studio API

Bun 1.3.14 + Elysia, Drizzle/postgres-js, Better Auth, Dodo Payments and Bun's native S3 client. The HTTP contract is [docs/web-studio/contract.md](../../docs/web-studio/contract.md). Every application route is prefixed `/api`; auth lives at `/api/auth/*`. `src/index.ts` applies checked-in Drizzle migrations before listening on `PORT` (4100 by default).

## Local development

From the repository root:

```sh
pnpm install
```

An existing `apps/api/.env` must be preserved. For a new checkout, create that file from `.env.example`, set a local `DATABASE_URL`, a random `BETTER_AUTH_SECRET` of at least 32 characters and a random `CALLBACK_SECRET`. Start your local Postgres separately, then:

```sh
cd apps/api
bun --watch src/index.ts
```

For the SPA's Vite proxy, use `PUBLIC_URL=http://localhost:5173` and `BETTER_AUTH_URL=http://localhost:5173`; Vite sends `/api` to port 4100. Production uses `https://studio.timbrel.samz.in` for both. Google OAuth's redirect URI is `${BETTER_AUTH_URL}/api/auth/callback/google`. Sessions use Better Auth cookies; new users start on the free tier with one free song. Without `RESEND_API_KEY`, development magic links print to stdout.

The following commands require no existing database or external service:

```sh
cd apps/api
bun test
bun scripts/boot-smoke.ts
```

Both start an isolated `initdb`/`pg_ctl` cluster in a temporary directory on an available loopback port and remove it afterward. Binaries default to `/opt/homebrew/bin`; set `PG_BIN` to use another Postgres installation. The available default binary on this machine is PostgreSQL 14.19; production targets PostgreSQL 17. Tests inject storage, Modal and checkout clients, but use a real database, real Standard Webhooks signatures, real Modal HMACs and a real Better Auth magic-link flow. They never connect to the `.env` database. The boot smoke starts `bun src/index.ts` with synthetic secrets and empty integration settings, then runs `curl /api/me`, expecting 401.

```sh
# From repository root
pnpm --filter api check-types
pnpm --filter api db:generate
```

`db:generate` generates SQL and migration metadata in `apps/api/drizzle`; schema lives in `src/db/schema.ts`. Auth tables follow Better Auth's documented core schema. When adding auth plugins, use the Better Auth schema generator against `src/auth.ts`, reconcile the generated tables, then regenerate Drizzle migrations. Import `App` as a type from `src/app.ts` for Eden Treaty. Tests should import `createApp` from `src/app-factory.ts` to avoid loading production environment settings. `createApp` is also re-exported by `src/app.ts`.

## Configuration

All variable names and example values are documented in `.env.example`:

- Runtime/auth: `NODE_ENV`, `PORT`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `PUBLIC_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
- Mail: `RESEND_API_KEY`, `MAIL_FROM`.
- Payments: `DODO_API_KEY`, `DODO_WEBHOOK_SECRET`, `DODO_ENVIRONMENT` (`test_mode` or `live_mode`), `DODO_PRODUCT_MONTHLY`, `DODO_PRODUCT_YEARLY` (the Timbrel Pro subscription products; required in production), `MONTHLY_SONG_ALLOWANCE` (Pro songs per allowance month, default 150). `DODO_PRODUCT_PRACTICE`/`DODO_PRODUCT_STUDIO` are no longer read.
- Storage: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
- GPU: `MODAL_WEB_URL` (origin without `/web/jobs`), `MODAL_KEY`, `MODAL_SECRET`, `CALLBACK_SECRET`.
- Link import (off by default): `LINK_IMPORT`, `YTDLP_COOKIES_FILE`, `YTDLP_PROXY`, `YTDLP_POT_URL`, `YTDLP_PATH`, `ODESLI_API_KEY`, `LINK_IMPORT_HOURLY_LIMIT`. See "Link import" below.

Development can boot with empty external service credentials. Missing storage/checkout returns 503; a missing Modal configuration returns 502 and the job doesn't count. Missing `DODO_WEBHOOK_SECRET` returns 503 until configured. Google requires both client variables or neither. `NODE_ENV=production` requires the integration credentials and disables development mail fallback. Display prices live in `PLAN_PRICES` (`packages/core/src/web.ts`); Dodo product prices remain authoritative.

## Billing (Timbrel Pro subscription)

Code: `src/billing.ts`. One plan, billed monthly or yearly through Dodo subscriptions.

- **Free tier:** one free song. It is available while the account has no separation that didn't fail, and covers a 1–6 stem split (7–12 stems count as two songs, so they need Pro).
- **Pro allowance:** `MONTHLY_SONG_ALLOWANCE` songs per allowance month on both periods, no rollover. Months are anchored to the subscription start (`created_at`), clamped to short months (Jan 31 → Feb 28), so yearly plans refill monthly too.
- **Counting:** 1–6 stems = 1 song, 7–12 = 2 (`songsFor`). "Other" can't be requested, so it is free. Usage is never stored as a counter: it is the sum over this month's Pro separations that didn't fail, so a failed, timed-out, unstartable or deleted job gives its song back automatically.
- **Starting a split** (`POST /api/songs/:id/separations`) takes a per-user advisory lock, then: usable Pro with room → `plan: "pro"`; Pro without room → 402 `{error:"allowance_exhausted"}`; Pro on hold (renewal failed after the grace window) or Free without the free song → 402 `{error:"plan_required"}`.
- **Checkout** (`POST /api/billing/checkout`) creates a Dodo checkout session for `DODO_PRODUCT_YEARLY`/`DODO_PRODUCT_MONTHLY` with metadata `{userId, period, pendingSongId?, pendingStems?}` (stems comma-joined) and return URL `${PUBLIC_URL}/billing/return` (Dodo appends `status`). A user who already has a live subscription gets 409 `already_subscribed`; returning customers reuse their Dodo `customer_id`. The studio resumes the pending split itself after `/me` reports Pro.
- **Portal** (`POST /api/billing/portal`) returns a Dodo customer-portal session for cancelling or updating the card; 404 `no_subscription` if the user never subscribed.
- **Webhooks:** every `subscription.*` event (active, renewed, updated, plan_changed, cancelled, past_due, on_hold, failed, expired, paused…) carries the whole subscription, so the handler upserts that snapshot into `subscriptions`, keeping the one with the newest event `timestamp`. Replays and out-of-order deliveries are no-ops. The user is found by `metadata.userId`, then by a known subscription id, then by the customer's email. Status mapping: `active` → Pro (`canceling` if `cancel_at_next_billing_date`), `past_due` → Pro/`past_due` and still usable, `on_hold` → Pro/`past_due` but blocked, `cancelled` → Pro/`canceling` until `next_billing_date`, then Free; `failed`, `expired`, `paused`, `pending` → Free. A subscription's own `payment.succeeded` is ignored.
- **Credit packs (retired).** Migration `0002_subscriptions` gives everyone holding unused credits Pro without billing (`plan_grants`): one month per 12 credits, rounded up, between 1 and 12 months, starting at the migration. Balances and the ledger stay as a record. Jobs already paid with credits still refund to the balance if they fail. A late one-off pack `payment.succeeded` (metadata `{userId, packId}`, checkout opened before the deploy) becomes Pro time the same way, once per payment. `/api/credits` and `/api/credits/checkout` are gone.

## Artwork and stem energy

- `POST /api/songs` accepts `artwork: {contentType: "image/jpeg"|"image/png"|"image/webp", bytes ≤ 2 MiB}` and returns `artworkUploadUrl` (a string: a 15-minute presigned R2 PUT to `uploads/<user>/<song>/artwork`, signed for `Content-Type` = the declared `contentType`). Upload it before calling `/uploaded`; that call HEADs it, keeps it only if type and byte length match the declaration, and deletes it otherwise. Artwork problems never fail the song.
- Spotify imports copy the track's cover (HTTPS on Spotify/YouTube/Apple image CDNs only, no redirects, ≤ 2 MiB, JPEG/PNG/WebP) into the same key. `coverUrl` remains the original URL.
- Song JSON has `artworkUrl` (a one-hour signed GET, or null) and `stemEnergy` (each stem's share of RMS energy from the job's `peaks.json`, summing to about 1; null until a split completes or if peaks can't be read). See `stemEnergyFromPeaks` in `@timbrel/core`.

## Webhooks and callbacks

Dodo webhooks go to `${PUBLIC_URL}/api/webhooks/dodo`. Configure Standard Webhooks signing secret in `DODO_WEBHOOK_SECRET` and subscribe the endpoint to the `subscription.*` events. Modal receives `${PUBLIC_URL}/api/internal/modal/{separationId}` and signs `${timestamp}.${rawBody}` with `CALLBACK_SECRET`. Webhook/callback payloads are capped at 1 MiB and verified before parsing. Other JSON request bodies are capped at 1 MiB by Bun. Upload declarations and actual R2 HEAD metadata enforce 100 MiB, audio content type and matching byte length. Allowance use depends solely on the validated requested stem count; Modal must independently reject audio longer than 600 seconds.

R2 upload URLs last 15 minutes; result GET URLs last one hour. R2 CORS must permit the SPA origin, PUT/GET/HEAD and Content-Type. Optional live check (uses configured R2 credentials, writes a unique `smoke/` prefix and removes it):

```sh
cd apps/api
bun scripts/r2-smoke.ts
```

The sweeper runs every minute, polls queued/running jobs older than 20 minutes and fails error/unknown jobs, or any job older than 30 minutes (failed jobs don't count toward the plan). Terminal callbacks are ignored. Song deletion is soft in the database, fails active separations (so they don't count) and removes both R2 prefixes (audio, artwork and stems); repeated DELETE retries storage cleanup. Project patches replace supplied top-level fields and merge supplied mixer stem entries.

## Link import (Spotify links)

`POST /api/songs/import { url }` turns a Spotify **track** link into an ordinary uploaded song. It is behind a feature flag: **`LINK_IMPORT` defaults off**, and with it off the route returns 404 and `GET /api/me` reports `features.linkImport: false`, which hides the UI. Turning it off is an `.env` edit plus `docker compose -p timbrel up -d`.

Accepted: `open.spotify.com/track/…` (including `/intl-xx/` and `?si=`), `spotify:track:…`, album links with `?highlight=spotify:track:…`, and `spotify.link` / `spotify.app.link` short links that lead to a track. Everything else (YouTube, Apple Music, playlists, albums, artists, podcasts) gets 400 with `{ error, message }`, where `message` is UI copy ("Paste a Spotify song link.").

Flow (code in `src/import/`):

1. The request validates the link, checks the per-user limits (2 importing at once, `LINK_IMPORT_HOURLY_LIMIT` per hour, default 10), inserts a song with status `importing`, `source: { provider: "spotify", url }`, and returns 202 at once.
2. A worker in the API process (global concurrency 2, 5 minute deadline per import) resolves metadata with song.link/Odesli, the open.spotify.com page's `og:`/`music:` tags and Spotify oEmbed. No Spotify credentials and no Spotify audio are involved.
3. It downloads the matching **public YouTube upload**: the YouTube Music/YouTube link song.link reports, otherwise the best `ytsearch5:` result scored by `pickBestYtCandidate` from `@timbrel/core`. yt-dlp runs with `bestaudio`, `--max-filesize 100M` and `--match-filter "duration <= 600"` into a temporary directory that is always removed.
4. The audio goes to R2 at the song's normal `uploads/<user>/<song>/source` key, and the row becomes `uploaded` with title, artist, duration, size, MIME type and `coverUrl`. From there, separation is unchanged.

Failures set status `import_failed` and `importError` to a sentence that is safe to show (bot check or expired cookies → "Import is temporarily unavailable…", age-restricted, region-blocked, removed, too long, too large, no match, timeout). Raw yt-dlp output is logged server-side as `[import] <songId> <code> …`, with proxy credentials and cookie paths redacted. `POST /api/songs/:id/import/retry` retries a failed import, subject to the same limits. Imports live in memory, so on boot any song still `importing` is marked failed ("The import was interrupted. Try again.").

### Getting past YouTube's bot check on kvm4

YouTube blocks kvm4's datacenter IP ("Sign in to confirm you're not a bot"), even with a PO token. Plain yt-dlp won't work there. Configure at least one of these:

- **Cookies (initial deployment).** Use a throwaway Google account, not a personal one, because YouTube can ban accounts used this way. In a private browser window, sign in to youtube.com, export `cookies.txt` (Netscape format) with an extension such as "Get cookies.txt LOCALLY", then close the window without signing out. Install it on kvm4:
  ```sh
  install -d -m 700 -o 1000 /opt/timbrel/secrets
  install -m 600 -o 1000 cookies.txt /opt/timbrel/secrets/ytdlp-cookies.txt
  ```
  `deploy/kvm4/docker-compose.yml` mounts it read-only at `/run/secrets/ytdlp-cookies.txt` and sets `YTDLP_COOKIES_FILE`. yt-dlp rewrites its cookie jar, so each run gets a private temporary copy. The file must exist even when unused (an empty file means "no cookies"). Cookies expire after days to weeks. When they do, imports fail with "temporarily unavailable" and the log shows `temporarily_unavailable … not a bot` or `cookies are no longer valid`. Replace the file; no restart is needed.
- **Proxy.** `YTDLP_PROXY=http://user:pass@host:port` (a residential proxy). Only yt-dlp traffic uses it.
- **PO tokens.** `YTDLP_POT_URL=http://<bgutil-provider>:4416` points the bundled bgutil plugin at a separately run `brainicism/bgutil-ytdlp-pot-provider` server. Its version must match the plugin (2.0.2).

The boot log prints `[import] link import on · cookies: … · proxy: … · PO-token provider: …`.

Image contents: the pinned yt-dlp standalone binary (`YTDLP_VERSION` build arg with a SHA-256 check), deno (the JS runtime yt-dlp uses for YouTube's challenges, passed as `--js-runtimes deno`), ffmpeg, and the bgutil plugin zip in `/etc/yt-dlp-plugins/`. YouTube breaks yt-dlp regularly. To update, bump `YTDLP_VERSION` and both checksums from the release's `SHA2-256SUMS`, then redeploy. Tests use fakes only: a fake resolver and downloader, and a shell-script stand-in for the yt-dlp binary. They never touch the network or download audio.

## Container deployment files

`apps/api/Dockerfile` builds from the monorepo root with `packages/core` included and explicitly copies API source/migrations to exclude `.env`. `deploy/kvm4/docker-compose.yml` defines PostgreSQL 17 Alpine on an internal network and the API bound to `127.0.0.1:4100`. Its `.env` belongs in `deploy/kvm4`, with `DATABASE_URL` using host `timbrel-postgres:5432` and `POSTGRES_PASSWORD` matching that URL. An outbound network allows API calls to R2, Modal, Google, Resend and Dodo. These files do not configure Caddy or deploy anything.

## Documentation verification

Context7 resolve and query calls were attempted but returned its monthly quota error. APIs were checked against official Elysia/Better Auth, Drizzle, Dodo and Bun documentation and the installed SDK type definitions:

- https://better-auth.com/docs/integrations/elysia
- https://better-auth.com/docs/adapters/drizzle
- https://better-auth.com/docs/plugins/magic-link
- https://better-auth.com/docs/concepts/database
- https://orm.drizzle.team/docs/get-started/postgresql-new
- https://orm.drizzle.team/docs/migrations
- https://github.com/dodopayments/dodopayments-typescript
- https://docs.dodopayments.com/developer-resources/webhooks
- https://bun.sh/docs/runtime/s3

The subscription, artwork and stem-energy additions (December 2026) follow the shared contract in `design/IMPLEMENTATION-PLAN.md`, which supersedes the credits parts of `docs/web-studio/contract.md`. `packages/core` gained `stemEnergyFromPeaks` (additions only).
