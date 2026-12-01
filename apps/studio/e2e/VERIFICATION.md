# M3 verification

- `pnpm --filter studio check-types`: passed, exit 0.
- `pnpm --filter studio lint`: passed, exit 0.
- `pnpm --filter studio build`: passed; Vite production build in 2.63s.
- `pnpm --filter studio test:e2e`: **2 passed (22.5s)** on Chromium.
- `transitions-agent` 0.11.1: **94/100**, above the 75 target.
- Authorized hosted Revamp request: blocked by the connected Free license (Business required); no fix applied. CLI sign-in succeeded.

## Browser coverage

The required flow was first driven through T3 browser MCP navigation, snapshots, clicks, file upload and evaluation. The standalone Playwright MCP tool names were not exposed. A repeatable Playwright suite then exercised the same flow and additional assertions:

- Mock login starts with 12 credits and a ready demo song.
- Upload the generated 24-second WAV, select Guitarist, confirm 2 credits, and sample a forward-only progress bar until completion; balance becomes 10.
- Open the studio and evaluate a moving playhead. The manual MCP pass observed 0.023 → 1.219 seconds while pitch was +2, with no engine error.
- Solo acoustic guitar; pan it right; change tempo to 96 BPM and pitch to +2. Chords C / Am / F / G become D / Bm / G / A, and the key becomes D major.
- Click section B to enable its 8–16 second loop. Exercise count-in cancellation, metronome, Space/M shortcuts and lyrics.
- Reload and verify mixer, pitch and loop persistence.
- Download a browser-rendered 24-bit WAV, check RIFF/header/audio content, and confirm right-channel energy exceeds left-channel energy for the soloed, panned guitar. Download the original-stem ZIP and inspect its entries.
- Buy the 10-credit Starter pack in mock mode; return receipt and header show 20 credits.
- Reject a non-audio fixture; replace overlapping acoustic/electric guitar with their parent; show a zero-balance Buy credits tray carrying the 2-credit requirement.
- Capture and inspect the mobile studio with its vertical transport rail.

## Screenshots

All paths below are relative to `apps/studio/`:

- [01-login.png](screenshots/01-login.png) — `e2e/screenshots/01-login.png`
- [02-library.png](screenshots/02-library.png) — `e2e/screenshots/02-library.png`
- [03-stem-picker.png](screenshots/03-stem-picker.png) — `e2e/screenshots/03-stem-picker.png`
- [04-confirm-cost.png](screenshots/04-confirm-cost.png) — `e2e/screenshots/04-confirm-cost.png`
- [05-upload-progress.png](screenshots/05-upload-progress.png) — `e2e/screenshots/05-upload-progress.png`
- [06-studio.png](screenshots/06-studio.png) — `e2e/screenshots/06-studio.png`
- [07-export.png](screenshots/07-export.png) — `e2e/screenshots/07-export.png`
- [08-credits.png](screenshots/08-credits.png) — `e2e/screenshots/08-credits.png`
- [09-purchase-success.png](screenshots/09-purchase-success.png) — `e2e/screenshots/09-purchase-success.png`
- [10-mobile-studio.png](screenshots/10-mobile-studio.png) — `e2e/screenshots/10-mobile-studio.png`
- [11-insufficient-credits.png](screenshots/11-insufficient-credits.png) — `e2e/screenshots/11-insufficient-credits.png`

## Artifacts and limits

Raw outputs: `e2e/test-output.log`, `e2e/type-output.log`, `e2e/lint-output.log`, `e2e/build-output.log`. Motion findings: `e2e/MOTION-AUDIT.md` and `e2e/motion-audit.json`.

Live OAuth/magic-link delivery, R2 CORS/signed uploads, GPU separation and Dodo webhooks were not verified; those need the parallel API/cloud work and deployment infrastructure. Other browsers are untested. The documented decoded-stem memory cost remains. Rendered exports use WAV; original real stems use FLAC, while mock originals are synthesized WAV. HTTP API shapes match the contract. No core changes are required. No commit or deployment was performed.
