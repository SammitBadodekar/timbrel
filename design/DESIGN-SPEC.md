# Timbrel Studio: build spec (dark redesign)

The designs live in `design/timbrel-saas.pen` and are exported as PNGs to `design/review/r7/`. The PNGs are the visual source of truth: open them and match them.

| Board | File |
|---|---|
| Logo | `00-logo.png` |
| Sign-in | `01-sign-in.png` |
| Check email (verifying) | `01b-check-email-verifying.png` |
| Check email (wrong code) | `01c-check-email-wrong-code.png` |
| Library | `02-library.png` |
| Stem picker | `03-stem-picker.png` |
| Mixer | `04-mixer.png` |
| Motion | `05-motion-spec.png` |

Seven rounds of review by two reviewers landed at 8.6–8.7/10. The **round-7 consensus fixes** listed per screen below are not yet in the PNGs. Build them in.

Motion principles come from `apps/studio/DESIGN-PRINCIPLES.md` (benji.org/family-values and transitions.dev recipes; `src/transitions/*.md` hold the recipes and `src/assets/recipes.css` holds existing implementations). Reuse those before writing new ones.

## Global system (already in place: `src/assets/tokens.css`, `src/components/brand/*`, `src/lib/stemColors.ts`)

- **Look:** dark "studio at night".
  - Background `--tb-bg` #0B0B0A, panels `--tb-panel` #121211, cards `--tb-card` #1A1A18, edges `--tb-edge` and `--tb-edge-strong`.
  - Text `--tb-text` #F4F2EC, secondary #A9A59C, tertiary #8D887F. Don't go dimmer than #8D887F for any readable text.
- **Colour means sound.** The only hues allowed are stem colours (`stemColor(kind)` / `--stem-*`).
  - Status, progress, credits, loop, meters, avatars, failure and success all use off-white at different opacities. **No red, no green, no amber for state.**
  - A failed job is shown with a hatched cover plus a "!" glyph.
- **Type:**
  - Inter Tight for UI.
  - Geist Mono for data: time, bpm, key, credits, counts, mono labels in CAPS with 0.06em tracking.
  - Instrument Serif italic for one expressive word per screen at most ("*part.*", "*want to hear?*").
  - Mono is for data only. Write prose and status sentences in Inter Tight 13 px #A9A59C.
- **Chord and key names:** always render through `<ChordName name="D♭m" />` (vector ♭).
- **Logo:** `<Logo />` / `<LogoMark variant="compact|full|icon" />`. The wordmark is lowercase "timbrel"; prose uses "Timbrel".
- **Radii:** buttons 9–12 px, cards 14–18 px, dialog 24 px, pills 999 px.
- **Primary button:** off-white fill with #0B0B0A text. Only one solid primary per view. Secondary buttons use a 6% fill and a 1 px off-white border at 20%. The disabled token is a 6% fill, no stroke, and text at #8E887E.
- **Say each fact once per view.** Don't repeat counts or state words (for example, don't show "24 songs" next to a sidebar "24").
- **Motion tokens:**
  - Movement: `--ease-smooth-out` cubic-bezier(.22,1,.36,1).
  - Emphasis: bounce tokens.
  - Open is slower than close: 250 ms in, 150 ms out.
  - Animate only transform, opacity and filter. Resolve layout first, then FLIP.
  - Under `prefers-reduced-motion`, jump to the end frame with the same focus target.
  - Live values: playhead, time and chords follow the **audio clock**. Meters and zoom use time-based smoothing (equivalent to 8% per frame at 60 Hz).

## File ownership (parallel agents: stay inside your files)

Don't edit `src/assets/main.css`, `tokens.css`, `src/components/brand/*`, `src/lib/stemColors.ts`, or another agent's files. Put new styles in **your own stylesheet** (`src/assets/screens/<screen>.css`), import it from your component, and scope it under a root class. Shared hooks or utilities that you need go in a new file under your ownership.

| Agent | Owns |
|---|---|
| A · Auth | `src/routes/login.tsx` and new `src/components/auth/*`. Backend auth changes go in `apps/api/src/auth.ts` and `apps/studio/src/lib/auth.ts`. |
| B · Shell + Library | `src/components/AppShell.tsx`, `src/components/Library.tsx`, `src/components/Credits.tsx`, new `src/components/library/*` |
| C · Stem picker | `src/components/SeparationPanel.tsx`, new `src/components/picker/*` |
| D · Mixer | `src/components/Studio.tsx`, `StemRow.tsx`, `TransportDock.tsx`, `Waveform.tsx`, `Lyrics.tsx`, `ExportPanel.tsx`, new `src/components/mixer/*` |

## Screen requirements

### A · Sign-in, check email, wrong code (`01`, `01b`, `01c`)

- **Layout:** split. The left column (420 px, x=64) is vertically centred. The right side holds the prism hero.
- **Hero:** an **equilateral** prism. This is the product owner's explicit choice; don't change it to the logo wedge.
  - The input is a white waveform beam with vertical bars, coming from the lower left and stopping just before the prism face.
  - Six stem rays fan out straight and never cross. Each one is waveform bars that grow as they spread, then bends with a smooth elbow into a horizontal lane that ends at a 40 px play pill.
  - Draw it as SVG. Generate the bars deterministically with a seeded RNG.
- **Preview column (136 px wide):**
  - Header `Listen to the demo` (paused). While playing it reads `NIGHT DRIVE (DEMO) · 0:24 / 1:00`.
  - First pill `▶ Original mix`, then a divider, then VOCALS, GUITAR, PIANO, DRUMS, BASS, SYNTH.
  - Playing pill: pause glyph and a 2 px progress rail inside the pill.
  - Only one source of truth for progress. The lane playhead sits at the same fraction along the **straight** lane segment.
  - Non-playing lanes drop to 60%.
  - Playback starts only on click. Use a demo audio asset if one exists; if not, keep the UI wired to a TODO-free no-audio fallback that still animates progress from a timer.
- **Form:**
  - "Hear every / *part.*" headline.
  - One line: "Separate vocals, drums, bass and more. Choose up to 12 stems per song from 60 instruments."
  - A 20 px heading "Sign in or create an account", then "First song free · no card required".
  - Off-white "Continue with Google" button with the full-colour G.
  - "or use email" divider.
  - Labelled email field: 1 px #6B675F outline, 2 px off-white focus ring, placeholder #8D887F.
  - "Send code and sign-in link" button, shown disabled until the email is valid.
  - Legal line with underlined Terms and Privacy Policy.
- **Check email:**
  - The headline stays pinned; only the form block swaps (card-resize plus text swap, 150 ms).
  - "Check your email", then "Sent to **maya@x** · Change email" (underlined link).
  - "You can also use the sign-in link in the email."
  - "Enter the 6-digit code": **one input** styled as 6 cells, split 3+3. It accepts paste and autofill (`autocomplete="one-time-code"`).
  - A 20 px status slot with these states:
    - `Checking code…` with a shimmer;
    - `That code didn't match. Enter the code again or use the sign-in link.`;
    - `Code expired. Send a new one.`;
    - `Couldn't check the code · Try again` (keeps the digits).
  - **Error state:** a single group treatment, not six bright outlines. Show a 1.5 px stroke on the group, run error-state-shake once, select all digits with the caret in cell 1, and keep "Send a new code" as a text link.
  - Resend is disabled while counting down ("Resend in 0:42", text #8E887E) and becomes active at 0. Announce changes through `aria-live`.
- **Backend:**
  - The API uses better-auth `magicLink` with optional Google. Add better-auth's **emailOTP** plugin (server: `apps/api/src/auth.ts`; client: `apps/studio/src/lib/auth.ts`) so a single email carries both the link and a 6-digit code.
  - Keep magic link working.
  - Keep the API tests green: `cd apps/api && bun test`.
  - If emailOTP can't work with the current setup, say so and ship a link-only check-email state. Don't fake code verification.
- **Motion:**
  - The prism entrance runs once per session: the input draws over 600 ms, then the rays stagger in 40 ms apart.
  - Submit swaps the heading in place.
  - Code accepted: spinner morphs to a check over 250 ms, then the page slides 8 px into the Library.

### B · App shell and Library (`02`)

- **Shell:**
  - Left sidebar, 232 px:
    - compact logo lockup;
    - nav: Library (with count), Exports, Settings;
    - credits card at the bottom: "7 credits" in mono 28, "1–2 per song", and a ghost "Top up credits" button that opens the existing Credits dialog;
    - neutral avatar.
  - The main panel is inset (10 px gutter) with an 18 px radius on #121211.
  - Restyle the existing Credits dialog to the dark system.
- **Header:** "Library" (30 px) with search (⌘K) and "Add song" as the only solid primary. Don't put a count after the H1.
- **Job card (in-progress separations):**
  - Status headline: "Refining drums · about 40 s left" (derived from the stage and the real ETA if available; otherwise stage text only).
  - A 5-stage rail (Upload, Separate, Refine, Encode, Analyse). The active segment fills partially with a shimmer.
  - Per-stem chips: ✓ when done, a spinner when active, 40% when pending.
  - The badge slot reads "IN PROGRESS", not "REFINING" repeated.
  - Queued jobs are 40 px sub-rows inside the same card: "Queued · starts automatically" in 13 px Inter Tight.
- **Filters:** a sliding pill with counts (All, Ready, In progress, Not separated, Failed). "Recently added" sort on the right.
- **Grid of song cards, 4 columns:**
  - **Covers are generated from the song's stems.** Draw at most 4 rows. The loudest stem takes about 50% of the height, and the rest of the stems merge into a grey row. Use real per-stem peaks if the API provides them (check `api-types.ts` and queries for peaks/analysis). Otherwise derive deterministic envelopes from the song id.
  - **Ready card:**
    - a permanent footer link "Open mixer →" (keyboard and touch reachable);
    - meta in mono: "E♭ maj · 94 bpm · 3:29" via ChordName;
    - "Artist · N stems" (count stems consistently: "6 stems + Other" or a total that includes Other; pick one and match the picker);
    - a secondary "▶ Preview" pill on the cover, shown on hover and focus.
  - **Exception cards** carry a badge and one action:
    - NOT SEPARATED: "Choose stems", which opens the picker;
    - FAILED: "!" glyph, a hatch at 5% with 6 px pitch, the reason in the artist line, "1 credit refunded", and "Retry · 1 credit".
  - The drop tile (dot texture) reads "Drop a song" with "or browse files" and accepts drag and drop onto the whole page, reusing the existing upload flow. Let row 3 peek above the fold, or add a bottom fade, so the grid reads as scrollable.
- **Motion:**
  - Tabs-sliding pill: 250 ms.
  - FLIP reflow on filter: 300 ms.
  - Skeleton reveal: 400 ms, staggered 40 ms and capped to the first row.
  - Stage label swap: 150 ms.
  - When a job finishes, the cover flies from the job card into its grid slot as a shared element (`view-transition-name`). If the slot is off-screen, update the count and show a "Ready · View song" toast.
  - Credits use number-pop-in.

### C · Stem picker (`03`)

The dialog opens over the Library and unfolds from its trigger: 250 ms in from 0.96 scale, 150 ms out.

- **Header:** the source chip (mini waveform, "name · 4:12") and "What do you *want to hear?*".
- **Presets:** "START FROM" with 5 preset cards from `STEM_PRESETS` in `packages/core/src/web.ts`.
  - Thumbnails show at most 3 rows of mini waveform: the hero stem large, the others at 30%.
  - Each card shows the stem count and cost in credits (`creditsFor`).
  - After an edit, show a single "Custom · based on Band" label in the Customize header. Don't use a BASE tag over the artwork.
- **First open is light:** presets, a one-line selection summary, a "Customize stems" disclosure, and the sticky footer. Customize expands over 300 ms.
- **Customize, rows in mixer order** (vocals, drums, bass, guitar, keys):
  - Chips: stem-hue tint and stroke when selected, with a ✓. When unselected, the dot shows its hue at 35%.
  - Split actions are **quiet ghost buttons** (no stroke, #A9A59C label and icon). Show the consequence ("→ 7 stems · 2 credits") on hover and focus. Always show it when the action would cross a price tier.
  - Vocals: one "Split vocals ▾" menu (By role: lead + backing / By voice: male + female). The kit gets "Split the kit ▾" as well, for consistency.
  - A split family shows a 12 px "Guitar · split into lead + rhythm" label above its row, with all chips aligned on the same x. "Restore full guitar" sits alongside.
  - Overlaps such as Acoustic: the chip at 45%, "Overlaps with lead and rhythm guitar" in 12 px #A9A59C, and a real "Replace with acoustic" button that previews the count and cost.
  - Use `stemsOverlap`, `isRefinedStem`, `stemMatches` and the catalog in `@timbrel/core` for the real rules and search. Keep "Search 60 instruments" and "Browse all 60".
- **Footer (sticky):**
  - A 12-segment meter filled in stem hues, with a tick between 6 and 7 and the labels "1–6 · 1 credit" and "7–12 · 2 credits".
  - "6 selected + Other included".
  - CTA "Separate · 1 credit". Show "Separate · free" when the first-song offer applies.
  - Below the CTA: "Balance after · 6 credits". Don't let a bare stem count and a bare credit count share a number.
  - Keep the existing submit logic and API calls.
- **Motion:**
  - Splitting: the parent chip becomes a label and the children grow out with FLIP 250 ms, with a 40 ms stagger.
  - The price uses number-pop-in with a bounce when it crosses the tier.
  - On submit, morph to "Separating…" and fly the spinner to the Library job card.

### D · Mixer (`04`)

- **Top bar:**
  - Back button, song title, and artist (Inter Tight at 60%).
  - "Separated 2 h ago · 7 stems".
  - Chips: KEY ("D♭ maj · orig E♭"), TEMPO ("80 bpm · orig 94", reflecting speed), METER "4/4".
  - Zoom segmented control "Fit song | Fit loop", then Share and "Export stems" (the primary; keep ExportPanel logic, restyled).
- **Timeline (one beat map drives everything):** use real analysis (`beatTimes`, `downbeatTimes`, `chords`, `sections`) from `SongAnalysis`.
  - BARS ruler: 11 px #A9A59C.
  - SECTIONS lane: pills with opaque fills.
  - CHORDS lane: spans with alternating 3% and 5% fills.
    - Label every span that is at least 28 px wide.
    - Past chords #918D84, next chord #A9A59C, the 2–4 after that #8A867E.
    - The current chord sits in a filled chip.
    - The lane label reads "CHORDS · −2 ST" when transposed, showing the chords as they now sound.
- **Loop:**
  - Bracket handles with 24×28 px hit areas, snapping to bars, keyboard-adjustable by bar.
  - Neutral fill (4% off-white) with edges at 40%.
  - Its readout lives in the transport ("Loop · bars 39–54", with "Verse 2" on a second line), not on the ruler.
  - The playhead is a 1.5–2 px off-white line with a triangle head, the only pointed marker.
- **Lanes:**
  - 3–4 px stem-hue rail on the lane edge.
  - Name, then the fader: 4 px track, thumb, a 0 dB tick, and one gain-to-position scale for every lane. Show dB in mono 11 px on every lane. Double-click resets to 0 dB.
  - S and M buttons, 36 px:
    - active M: off-white fill with a dark glyph;
    - active S: stem hue at 20% with a hue stroke.
  - A muted lane keeps its hue at about 25% and shows a "MUTED" tag.
  - Waveforms use about 85% of the lane height. Use real peaks.
    - Transient stems (drums, vocals, guitars, keys) draw as bars.
    - Sustained, low stems (bass, other) draw as a filled envelope at 55% opacity with a 1.5 px hue edge. Document this rule in code.
  - No played/unplayed dimming; only mute dims.
  - Thin section guides (6%) run through every lane.
  - With more than 7 lanes the stack scrolls while the ruler, sections, chords and transport stay pinned. Show a visible scroll affordance.
- **Transport:**
  - Prev and play/pause (52 px off-white disc, morph icon).
  - Mono time "1:42.3 / 3:29" with "Song time · bar 41 · beat 1".
  - "Loop" toggle with an on state.
  - Large current chord with "→ A♭ in 8 beats" (12 px #A9A59C).
  - Speed, Pitch and Count-in steppers with 28–32 px targets.
  - L/R meter, neutral, with a peak-hold tick.
- **Motion:**
  - The playhead, time and chord boundary follow the audio clock (StudioEngine).
  - Meters are smoothed.
  - Zoom eases around the playhead or loop centre: ≤ 450 ms, smooth-out.
  - S/M: a short toggle; the waveform fades over 150–250 ms.
  - Arriving from the Library: the cover rows stretch into the lanes (shared element, 300 ms) while the remaining lanes reveal in parallel over 400 ms.

## Verify before you report

From `apps/studio`:
1. Run `pnpm check-types` and `pnpm lint`. Both must be clean for your files.
2. Run `pnpm build`.
3. Run the app in mock mode with `VITE_MOCK=1 pnpm dev --port <your port>` (A 5181, B 5182, C 5183, D 5184). Screenshot your screens with Playwright (it's already a devDependency; write a throwaway script under `e2e/` named for your screen) at 1440×900. Compare them against the PNG board and iterate until they match.
4. Run the existing `e2e/mock.spec.ts`. Fix anything you broke in your area, and report anything outside your area.

Don't run any ML or separation models locally. Don't commit or push. Report what you built, what's verified, what deviates from the boards and why, and the screenshot paths.

---

## Responsive pass (phone, tablet, small laptop)

The audit screenshots are in `apps/studio/e2e/screenshots/responsive/` as `{phone,tablet,laptop}-{1-login,2-library,3-picker,4-mixer}.png`. Re-run them with `VITE_MOCK=1 pnpm dev --port 5190`, then `node e2e/responsive-audit.mjs` (change `BASE` if you use another port; it also prints any horizontal overflow).

**Breakpoints to design and verify:**

| Name | Viewport |
|---|---|
| phone | 360×780, 390×844, 430×932 |
| tablet portrait | 768×1024, 820×1180 |
| tablet landscape / small laptop | 1024×768, 1180×820 |
| desktop | 1440×900 (unchanged from the boards) |

**Rules for every screen:**
- No horizontal page scroll at any width.
- Touch targets are at least 44 px on phone and tablet; hover-only affordances have a visible touch equivalent.
- Respect `env(safe-area-inset-*)`.
- Keep "colour means sound" and the type scale. Large type steps down about 15–25% on phone.
- Dialogs become bottom sheets on phone: a 24 px top radius, a drag handle, and the sticky footer above the home indicator. This follows family-values: trays, not full-screen jumps.
- Motion keeps the same tokens. Sheets slide in 300 ms and out 200 ms with smooth-out.

**Per screen:**

- **A · Sign-in and check email**
  - **Phone:** show a compact hero above the form. It is a horizontal strip about 180–220 px tall: the input waveform, the prism and the six rays ending in six small dots (no lanes), plus a single "▶ Listen to the demo" pill. Tapping a ray dot plays that stem. The form follows, full width with 16 px gutters.
  - **Tablet portrait:** stack the form on top (max-width 480, centred), with the full hero below it scaled to fit the width.
  - **Tablet landscape and up:** side by side, as on desktop, with the hero scaled down.
  - Check email follows the same layout. The code cells must fit a 360 px width.

- **B · Shell and Library**
  - **Phone:**
    - A top app bar (logo, credits chip, avatar) and a bottom tab bar (Library, Exports, Settings) with the safe area respected.
    - The grid is 1 column (2 columns at ≥ 560 px).
    - The job card stacks: title and status, then the rail, then the chips (which wrap).
    - Filters are a horizontally scrollable pill row with edge fades.
    - The drop tile becomes a compact "Add a song" row, because there is no drag on phone.
    - Preview and "Open mixer" are always visible on touch.
  - **Tablet:** the sidebar collapses to a 72 px icon rail (with a tooltip and an expanded label on focus), and the grid is 2–3 columns.
  - The Credits dialog becomes a bottom sheet on phone.

- **C · Stem picker**
  - **Phone:**
    - A bottom sheet.
    - Presets are a horizontally scrollable row with scroll-snap and partial peek.
    - Customize rows wrap their chips.
    - Split menus open as action sheets.
    - The footer (meter, summary, CTA, balance) stays sticky at the bottom with the CTA full width.
  - **Tablet:** a centred dialog at most 680 px wide, with presets in 3+2 or a scroll row.

- **D · Mixer**
  - **Phone:**
    - **Top bar:** back, title (truncates), and a ⋯ menu for Share, Export, Lyrics and Zoom. Key and tempo move into a compact chip row beneath it.
    - **Lanes:** each lane header becomes narrow, about 88–100 px: the colour rail, a short name, and S/M stacked or as small 32 px buttons. The fader opens in a lane sheet on tap of the name (volume, pan, dB, solo, mute).
    - **Timeline:** sections and chords stay, but chords show only the current and next. Default zoom is "Fit loop" if a loop exists, otherwise about 16 bars around the playhead, with horizontal pan by drag.
    - **Transport:** two rows. Row 1 is play, time and the current chord. Row 2 is Loop, Speed, Pitch and Count-in, as a scroll row or a "Practice" sheet. Respect the safe area.
  - **Tablet portrait:** keep desktop's structure with lane headers of about 160 px, a top bar that wraps Zoom and Share into a menu, and a transport that fits without clipping (drop the meter, or tuck it into a sheet).
  - **Landscape phone (844×390):** lanes and transport only, with the top bar collapsed.

Verify the same way as before: types, lint, build, the responsive audit with 0 overflow, and screenshots at every listed size. Keep the desktop 1440 screenshots unchanged. Also run `npx playwright test --config e2e/local-chrome.config.ts`; both tests must still pass.
