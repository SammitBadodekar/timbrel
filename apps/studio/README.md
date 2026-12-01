# Timbrel Studio · M3

A Vite / React 19 SPA for upload, paid separation, practice and export. Application
source and artifacts live in this directory; pnpm owns the workspace lockfile.

## Run

From the monorepo root:

```sh
pnpm --filter studio dev                         # real API at localhost:4100
VITE_MOCK=1 pnpm --filter studio dev              # self-contained local demo
pnpm --filter studio check-types
pnpm --filter studio lint
pnpm --filter studio build
pnpm --filter studio test:e2e
```

The dev server proxies `/api` to `http://localhost:4100` and ignores `e2e/`
artifacts in its watcher so trace writes cannot reload the app. Production uses
same-origin `/api/auth` and cookie sessions, and requires an SPA fallback to
`index.html` (deployment belongs to M4). Mock mode is a build-time flag: build
without `VITE_MOCK=1` for production. The tests start a mock server or reuse a
server already listening on 5173; that server must also be in mock mode.

The first Playwright run may require `pnpm --filter studio exec playwright install chromium`.
The fixture script creates a 24-second WAV in `e2e/fixtures/`. The complete flow
writes screenshots to `e2e/screenshots/` and traces on failures to `e2e/results/`.

## Implementation

- TanStack Router generates `src/routeTree.gen.ts` from the file routes. The
  pathless `_authenticated` layout guards Library, Studio and Credits with
  `/api/me` and owns the persistent header and studio transport.
- `src/lib/api-types.ts` mirrors `docs/web-studio/contract.md`.
  `src/lib/api.ts` is the typed JSON fetch / XHR upload boundary;
  `src/lib/mock.ts` implements the same methods, starts with 12 credits and one
  ready song, creates local audio blob URLs, and progresses separation over six
  seconds. Mock state is stored in `timbrel-mock-v1` and auth in
  `timbrel-mock-auth`; clear these localStorage keys to reset the demo.
- `src/audio/StudioEngine.ts` adapts the desktop engine into a single-output
  Web Audio graph, with gain → StereoPanner per stem → master → optional
  SoundTouch AudioWorklet. Loops, beat-grid clicks, count-in, tempo compensation
  and offline rendering retain the desktop clock model. `studioStore.ts` owns
  the engine and debounces project PATCHes by 800 ms, flushes on navigation,
  aborts abandoned media fetches, and reports save failures.
- Peak canvases appear while audio decodes. One shared rAF loop updates
  playheads, timecodes, current chords, lyric highlighting and morph icons by
  direct DOM writes. Continuous display values stay outside React state.
- The upload tray offers shared presets and grouped custom instruments,
  replaces parent/child overlaps, validates limits, confirms the live credit
  cost and opens a credits tray when the balance is insufficient. The job row
  maintains one monotonic upload → separation progress value and polls detail
  every two seconds while processing.
- Chord labels and the key follow pitch; BPM follows tempo. Section clicks
  enable a saved loop; the ruler creates loops, and practice controls expose
  exact start/end values. Keyboard shortcuts: Space, L, M, left/right arrows.
- Export supports 16-/24-bit browser-rendered WAV mixdown, individual WAV stems,
  minus-one and click tracks. Mixer gain, pan, mute/solo and optional tempo/pitch
  are reflected in the render. Original lossless FLAC stems download as a ZIP
  through client-zip. Mock originals are synthesized WAV files and are named
  `.wav` honestly; the real API uses `.flac`.
- Better Auth React client uses magicLinkClient and Google social login.
  Checkout sends `{packId}`, records the starting balance, redirects to Dodo,
  and polls `/api/me` for up to 20 seconds on return.
- Light desktop tokens map into shadcn variables; Inter is locally bundled.
  Only Button, Dialog, DropdownMenu and Tooltip were added with the shadcn CLI.
  Installed transitions.dev recipes are preserved under `src/transitions/`
  and in `src/assets/recipes.css`; Radix adapters use data-state keyframes.
  Tailwind's `--ease-out` / `--ease-in-out` are untouched. Reduced-motion rules
  cover CSS, view transitions and imperative icon morphs. Interface sounds are
  opt-in from the user menu and never play over an active studio mix.

Shared pure core modules are consumed with the `@core/*` source alias because
`@timbrel/core` does not export these subpaths. No core change is needed for M3;
adding explicit package exports would be a useful later cleanup. No desktop,
API, cloud or deployment source was edited by this implementation.

## Verification and limits

See `e2e/VERIFICATION.md` for results and all screenshots. The real Google /
magic-link flow, R2 PUT/GET permissions, GPU outputs and Dodo webhook delivery
require M2/M4 infrastructure and have not been exercised by these mock tests.
No HTTP contract deviation is introduced. Rendered MP3/FLAC is intentionally
omitted in favor of WAV plus original FLAC downloads, as permitted by the brief.
Decoding every stem has the same large-memory limitation documented for M3.
Exports cover the whole song; saved practice loops do not trim exports.

The motion audit is in `e2e/MOTION-AUDIT.md` and `e2e/motion-audit.json`. It was
run with `npx transitions-agent@latest --json --dir apps/studio`; JSON mode
avoids the CLI's automatic installation of machine-level agent instructions.
The CLI's initial unrecognized `--help` invocation installed two managed
instruction files; those exact additions were removed, preserving existing
instructions. No hosted fix, signup, PR or deployment was performed.

Context7 resolution was attempted first for the required library APIs but
returned its monthly quota error. Official documentation and installed
package declarations were used as the fallback:

- [TanStack Router · Vite](https://tanstack.com/router/latest/docs/framework/react/installation/with-vite)
- [TanStack Router · authenticated routes](https://tanstack.com/router/latest/docs/framework/react/guide/authenticated-routes)
- [shadcn/ui · Vite](https://ui.shadcn.com/docs/installation/vite)
- [Better Auth · magic link](https://www.better-auth.com/docs/plugins/magic-link)
- [Better Auth · React client](https://www.better-auth.com/docs/concepts/client)
- [Playwright · web server](https://playwright.dev/docs/test-webserver)
- [Playwright · downloads](https://playwright.dev/docs/downloads)
