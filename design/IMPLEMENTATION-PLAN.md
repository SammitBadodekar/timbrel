# Implementation plan: approved designs + subscriptions (Dec 2026)

**Source of truth for visuals.** The council-approved Pen file is `design/timbrel-saas.pen`, read through the `mcp__pencil__*` tools (see the Pen notes below). Exported frames are in `design/review/r13/`:
- `01`, `01b`, `01b2`, `01c`: sign-in screens
- `02`: Library
- `02s`: Library with loud real covers
- `03`, `03b`: stem picker, collapsed and customize
- `04`: mixer
- `05`: motion spec (every timing, focus and interruption rule)
- `06`: paywall
- `07`: stem palette

Final decisions are in `design/review/FIXES-r12.md`. Tokens and principles are in `design/review/DESIGN-PRINCIPLES.md` and `design/DESIGN-SPEC.md`. Treat the r13 PNGs as the visual spec; match them closely at 1440, and keep the existing responsive behaviour (phone/tablet) working.

**Pricing (founder decision, `packages/core/src/web.ts`).**
- **Free tier:** exactly one song.
- **Timbrel Pro:** one plan, billed $4.99/month or $24.99/year. Yearly is preselected.
- **Allowance:** the same allowance on both periods, refilling every month, with no rollover.
- **Counting:** a song with 1–6 stems counts as 1; 7–12 counts as 2. "Other" is free, and failed splits don't count.
- **Copy:** no exact numbers anywhere in the UI, and no refund wording.
- **Cap:** `MONTHLY_SONG_ALLOWANCE` env, default **150**. The founder will finalise the value.

## Shared API contract (agents A and B must match it exactly)

- **`GET /api/me`** → `{ user, plan: PlanState, features: { linkImport } }`
  - `PlanState` is in `packages/core/src/web.ts`.
  - `credits` is removed.
- **`POST /api/billing/checkout`**
  - Request: `{ period: "yearly"|"monthly", pendingSongId?: string, pendingStems?: StemKind[] }`.
  - Response: `{ url }`, a Dodo subscription checkout session.
  - The return URL is `${APP_URL}/billing/return?status=…`.
- **`POST /api/billing/portal`** → `{ url }`: the Dodo customer portal, for cancel/update. If Dodo doesn't support a portal in this SDK version, add `POST /api/billing/cancel` instead, which cancels at the period end.
- **`GET /api/billing/return`**: no API route is needed; the studio route `/billing/return` polls `/api/me` until `plan.tier === "pro"`.
- **`POST /api/songs/:id/separations`**
  - Unchanged body.
  - Errors:
    - **402 `{error:"plan_required"}`** when the free song is used and there's no Pro plan.
    - **402 `{error:"allowance_exhausted"}`** when Pro is out for the month.
  - A failed job returns its usage.
- **Song JSON** (`GET /api/songs` list and detail) gains:
  - `artworkUrl: string | null`: a signed GET URL for artwork, either uploaded or from the Spotify import.
  - `stemEnergy: Partial<Record<StemKind, number>> | null`: each stem's share of RMS energy, summing to about 1. It's computed server-side from the stem peaks when a separation completes, and is null until then.
  - `bpm` / `key` (existing analysis) stay available on the list item, so generated covers and card meta can use them.
- **`POST /api/songs`** accepts an optional `artwork: { contentType: "image/jpeg"|"image/png"|"image/webp", bytes: number }` (≤ 2 MB). The response then includes `artworkUploadUrl`. The studio extracts embedded cover art from the audio file client-side (ID3/MP4/FLAC picture) and uploads it.
- **Spotify import:** store the Odesli/Spotify thumbnail as the artwork. Download it server-side into R2 so it isn't hot-linked.
- **Dodo webhooks** (`/api/webhooks/dodo`, existing signature check): handle subscription active/renewed, cancelled (at period end), failed/on_hold (`past_due`) and expired. The handlers must be idempotent.
- **`?plan=yearly|monthly`** from the landing page: the studio stores it through sign-in, and after login opens the paywall with that period preselected. The free song still comes first. If the user is Free with the free song available, store the preference and show it on the paywall later.

## Ownership (do not edit files outside your area; coordinate through this contract)

**A · Backend:** `apps/api/**`, `packages/core/**` (additions only), `cloud/**` only if strictly needed, and DB migrations.
- **Billing:**
  - Subscriptions with Dodo: products from env `DODO_PRODUCT_MONTHLY` and `DODO_PRODUCT_YEARLY`.
  - Allowance accounting: per allowance month anchored to the subscription start. Yearly subscribers also refill monthly.
  - The free song for new accounts.
  - Migrating existing credit balances: any existing paying user with credits keeps working until the credits are used, or is granted Pro until a date. Choose the simplest safe option and document it.
- **Endpoints and data:** the endpoints above, the artwork upload, Spotify artwork, and `stemEnergy`.
- **Tests:** update and extend the bun tests. All must pass, including webhook idempotency, the 402 paths, failed-job reversal, monthly refill, and 7–12 counting as 2.
- **Cleanup:** remove `packs.ts` usage and credit endpoints, or leave them deprecated and unreachable.
- **Docs:** list the new env vars in `deploy/kvm4` docs or the README. Don't deploy.

**B · Studio Library, shell, billing UI:**
- **Files:** `apps/studio/src/lib/**` (api client, `api-types.ts`, the mock in `mock.ts`, queries), `AppShell`, `Library`, `components/library/**`, the credits routes (replace them with `/billing/return`), a new `components/billing/**` (paywall), and `components/covers/**` (generated covers).
- **Library:** match `02`:
  - The add band: dashed drop zone plus a Spotify input with Import inside.
  - The job strip with stage labels and Cancel.
  - Filters with real counts.
  - Cards: square covers with a hairline, a 4 px stem strip, a fixed 28 px footer, "Open mixer →" on hover and focus, and outline Retry / Choose stems.
- **Covers:**
  - Real artwork when `artworkUrl` exists.
  - Otherwise a **generated cover** (SVG), deterministic from song id + stems + `stemEnergy` + bpm. Port the four families (orbit with hub, centred record, stripes, dots coloured by column, song-map tiles) and the rules from the Pen frames: full stem hues, grain, a light vignette, no family repeated within 2 cards where possible, ≥ 3:1 contrast. The algorithms are summarised below.
  - Not-separated songs get the mono dot cover.
- **Sidebar plan card:** the Free state ("Free · 1 of 1 song used" + Upgrade) and the Pro state ("Yearly plan · Refills <date>", meter, "Used this month · plenty left").
- **Paywall `06`:** opened by a 402 from Separate (it carries the pending song and stems, and resumes after checkout), by Upgrade, or by `?plan=`.
  - Yearly is preselected.
  - The CTA "Continue with yearly · $24.99" morphs with the selection.
  - The billing outcomes follow the motion spec: canceled (selection kept), failed, and confirmed (focus moves to the queued row or the plan card).
- **Mock:** the mock API must implement the whole contract, including both 402s, the plan states, checkout (simulate success/cancel), artwork and stemEnergy, so the e2e tests run offline.
- **E2E tests:** extend `apps/studio/e2e/mock.spec.ts` with:
  - the free song;
  - the second split → paywall → yearly checkout success → the separation resumes;
  - the canceled checkout path;
  - allowance-exhausted Pro;
  - generated vs real covers;
  - `?plan=monthly` preselect.

**C · Studio picker, mixer, sign-in:**
- **Files:** `SeparationPanel` and `components/picker/**`, `Studio.tsx` and `components/mixer/**` plus `mixer.css`, `routes/login.tsx` and `components/auth/**` plus `auth.css`.
- **Picker `03`/`03b`:**
  - Cost on the CTA ("Separate 5 stems · 1 song"), the "Other · included" hatched segment with its tooltip, "Plenty left this month" (from `plan.usage.level`; read `/me` via B's query hooks).
  - Selected preset styling and "Band · modified".
  - The action grammar: "Split vocals · 7 stems · 2 songs".
  - Guitar options disclosure and group labels.
  - Tray capped at the viewport minus 64 px, with the header, search and footer pinned.
- **Mixer `04`:**
  - Cover in the title, no brand mark.
  - "6 stems + Other" meta.
  - Chord summary per section, with the current chord block at its real beat position.
  - Dashed loop guides with grips, and the "Loop end · after bar N" hint in the ruler.
  - A solid playhead with a label knockout.
  - Rhythm guitar `#FFD98A`.
  - Muted lane legible.
  - Flats as Noto Music at 1.0×.
  - A back/restart tooltip.
- **Sign-in `01`–`01c`:**
  - Pills legible with the selected outline, and play/pause in the header beside the timecode.
  - The merged free-song line.
  - 01b: a 24 px heading, resend directly under the cells, and the expired state.
  - 01c: whole-cell selection, ring plus halo, "That code didn't match. Try again.", and "2 attempts left".
- **E2E tests:** keep the existing tests green, and add assertions for the new picker cost wording and the mixer chord and loop.

**Shared rule:** C must not edit `lib/**`. If C needs a hook or a mock change, it asks the lead, who forwards it to B. B must not edit C's files. Everyone runs `pnpm --filter studio check-types`, `lint`, `build` and the e2e tests before finishing.

## Generated cover algorithms (from the approved Pen frames)

All covers use a 100×100 viewBox on a `#0F0F0E`/`#151514` ground, the **full** stem hues from `src/lib/stemColors.ts` / `07`, with grain (a sparse 1 px white noise layer at about 9%), a radial light at the seeded origin (white about 11% → 0) and a light radial vignette (edges ≤ 15% black). The seed is a hash of the song id.

- **Orbit:**
  - Concentric annuli around an origin near a corner, chosen from the seed, with a visible hub disc (`#EDEAE3`, about 7 units).
  - Ring width is `max(2, energy×22)` per stem in canonical order, cycling outward, with a gap of 2.6.
- **Record:**
  - Centred at (50,50): a full-bleed vinyl `#151514` with stem bands of width `max(2.5, energy×20)`, a 0.9 dark groove between bands, a centre label disc r 11 (`#EDEAE3`), and a spindle.
- **Stripes:**
  - Parallel bands at an angle of ±(15–75°), taken from a second hash.
  - Width `max(2, energy×42)`, gap `1.2 + 90/bpm`.
  - One pass only, keeping at least 30% dark space.
- **Dots:**
  - A 10-column dot field inside insets of 11 units, starting below the badge area (top 26).
  - A mirrored, gapless amplitude envelope per column.
  - Colour **by column**, in proportion to the stem energy shares.
  - Not-separated songs use the same geometry in `#EDEAE3` at 55%.
- **Tiles (song map):**
  - Columns are sections (from analysis sections, if any; else 8), rows are stems.
  - Rounded cells are filled where the stem plays: approximate it from the energy and seed when per-section data is missing.
  - Choruses are full height and other sections 62%.
  - Gaps of 3.5 units, 85% opacity.
- **Family choice:** from the seed, but avoid the same family as the previous 2 cards in list order (pass a hint from the grid).

## Pen notes (for reading exact values)

Use `mcp__pencil__execute` on `/Users/sammitbadodekar/timbrel/design/timbrel-saas.pen` with `Get(id)` to read sizes and colours. **Read only; never modify the Pen file.** Frame ids:

| Frame | Id |
|---|---|
| Library | `rrrrj` |
| Picker | `Knl2Y` |
| Picker, customize | `a6IjAf` |
| Paywall | `mZP15` |
| Mixer | `nTdfb` |
| Motion | `nvVzN` |
| Sign-in | `UWFDn` |
| Check email | `E4yFQ` |
| Wrong code | `GJeuz` |
| Resend available | `tUtds` |
| Palette | `IoFlx` |
