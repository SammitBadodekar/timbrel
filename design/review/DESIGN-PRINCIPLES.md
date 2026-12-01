# Timbrel Studio: UI principles

How the studio web app should look and move. Stack: React, Tailwind v4, shadcn/ui.
Surfaces: Library, Upload + stem picker dialog, multitrack Studio (waveform lanes,
chord lane, transport dock), Credits / purchase.

Sources (read 2026-10-14):
- **[FV]** benji.org/family-values: Family wallet. Simplicity, fluidity, delight. *Main source.*
- **[HK]** benji.org/honkish: Honk messenger. Presence, play, sound, small details.
- **[LL]** benji.org/liveline: real-time chart component. Lerp, 60fps, loading/empty states.
- **[DW]** benji.org/drawesome: drawing toolbar. Shape-changing toolbar, opinionated defaults.
- **[MI]** benji.org/morphing-icons-with-claude: 3-line morphing icons, rotation groups.
- **[AN]** benji.org/annotating, **[AG]** benji.org/agentation: "pointing beats describing".
- **[SITE]**: numbers taken from benji.org's own production CSS. The posts give almost
  no raw numbers, so these show what he actually ships.
- **[TD]** transitions.dev: motion tokens and recipes (see the last section).

The posts describe philosophy, not specs. Every ms, px, or bezier below comes from [SITE]
or [TD] unless a post is cited for it.

---

## 0. Tokens (paste once)

```css
/* app.css (Tailwind v4) */
@import "tailwindcss";

@theme {
  /* Easing (namespaced so Tailwind's built-in ease-out / ease-in-out are NOT overridden) */
  --ease-smooth-out: cubic-bezier(0.22, 1, 0.36, 1);   /* [TD] default for open/close/slide/resize */
  --ease-bounce: cubic-bezier(0.34, 1.36, 0.64, 1);    /* [TD] badge pop, tiny overshoot */
  --ease-digit: cubic-bezier(0.34, 1.45, 0.64, 1);     /* [TD] number pop-in */
  --ease-reel: cubic-bezier(0.16, 1, 0.3, 1);          /* [TD] spinning counter */
  --ease-snappy: cubic-bezier(0.175, 0.885, 0.32, 1.1);  /* [SITE] */
  --ease-settle: cubic-bezier(0.22, 0.9, 0.16, 1);       /* [SITE] */

  /* Type ([SITE]: Inter, small and dense, slightly negative tracking) */
  --font-sans: "Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono: "SF Mono", "SFMono-Regular", Consolas, Menlo, monospace;
}
```

Duration scale ([TD], use with `duration-<n>`. Tailwind v4 accepts bare numbers):

| ms | Use |
|---|---|
| 40 | per-item stagger |
| 80 | tooltip delay, first error-shake segment (shake = 4px, 80/60/60ms) |
| 150 | dialog/dropdown **close**, text swap, tooltip in, mute/solo (no bounce) |
| 250 | dialog/dropdown **open**, icon swap, tabs pill, page slide, accordion |
| 350 | toast/panel close, toast open |
| 400 | panel open, skeleton→content reveal |
| 500 | emphasis: success check, number pop-in, text reveal |

Scales: modal 0.96, dropdown 0.97 (close to 0.99), tooltip 0.98, toast 0.97.
Distances: 4px text swap, 4px error shake, 8px page slide, 12px text reveal, 16px toast.
Blur: 2px on most cross-fades, 3px page slide / text reveal, 8px success check.
Hover/colour feedback on [SITE] is `100–200ms ease`. Use `transition-colors duration-150`.

**Rules:** opening is slower than closing (250 in / 150 out). Never use `transition-all`.
List the properties. Animate only `transform`, `opacity`, `filter`. Every motion gets a
`motion-reduce:transition-none` / `motion-reduce:animate-none` guard ([TD]).

---

## 1. Visual baseline [SITE]

- **Type:** Inter, `antialiased`, body 16px. UI text is small: `text-sm/5` (14/20) with
  `tracking-[-0.00563rem]`. Secondary text `text-[13px]`. Meta/labels `text-[11px]` or `text-xs`,
  weight 460 (`font-[460]`). Uppercase only for tiny section labels. Headings stay small:
  page h1 `text-[19px] font-medium tracking-[-0.01875rem]`, section h2 `text-[15px] font-semibold`.
  Hierarchy comes from weight and opacity, not size.
- **Colour:** text `#111`, muted `text-black/40`, secondary `text-black/65`, hairlines
  `#f2f2f2` drawn as `shadow-[inset_0_0_0_1px_#f2f2f2]` (no layout shift). Primary button is
  `bg-[#111] text-white`.
- **Radii:** 6px (`rounded-md`, .375rem) for buttons, nav items, tooltips. 8px (`rounded-lg`)
  for cards and panels. 12–16px for big surfaces and dialogs. `rounded-full` for avatars/dots.
- **Sizes:** button sm `h-8 text-[13px] font-medium`, lg `h-[46px] text-[15px] font-medium tracking-[-0.01em]`.
  Tooltip `px-2 py-[0.3rem] rounded-md bg-black text-white text-xs font-[460]`.
- **Reading width:** long text max `70ch`.
- **Mono** (`font-mono tabular-nums`) for timecodes, BPM, key, credit amounts.

---

## 2. Simplicity: reveal gradually [FV]

**2.1 Show the basics; hold everything else until it matters.**
Library shows title, artwork, stem count, status. Per-stem export, re-separate and model
choice live behind a row action. Studio first paint is lanes + transport. Mixer
sends, routing and chord editing open on demand.

**2.2 Use trays for transient work, not routes.** Confirmations, warnings, export options,
"buy more credits" and the stem picker are trays (shadcn `Dialog`/`Popover`/`Drawer`) laid
over the current context. Full routes are only for durable places (Library, Studio, Credits).
A tray can grow into a full screen when the flow gets big.
*Why:* full-screen transitions "displace users from where they just were", while trays
"preserve context" [FV].

**2.3 One job per tray step.** The upload dialog is a sequence: (1) drop file / paste link →
(2) pick stems → (3) confirm cost → (4) progress. Each step holds one piece of content or
one primary action.

**2.4 Make consecutive steps different heights.** "Each subsequent tray is designed to vary in
height. This makes the progression unmistakably clear" [FV]. Rewrite copy if needed so step
heights differ. Animate the height with *card resize* (300ms, `ease-smooth-out`): measure
content and transition `height`, or use `grid-template-rows: 0fr→1fr`.

**2.5 Title and icon on every tray step.** The top-left icon is **X** on step 1 and a **back
chevron** on later steps. It morphs between the two rather than swapping (see 3.6).

**2.6 Trays take the context's theme.** Inside the dark Studio, trays are dark. In the light
Library, they're light [FV].

**2.7 Tint destructive trays red.** "Delete project" or "delete stems" gets a red-tinted tray
(`bg-red-50` / dark `bg-red-950/40`) so the background carries the weight [HK].

---

## 3. Fluidity: fly, don't teleport [FV]

**3.1 No static transitions.** Every state change shows how you got from A to B. "A lifeless
product feels like a dead product" [FV]. Motion has to explain the structure. It isn't decoration.

**3.2 Directional motion.** Tabs and steps slide toward the side you picked: tab to the right
means content enters from the right (+8px, 3px blur, 250ms). Back means the reverse. Keep a
`direction` value (`1 | -1`) in state and feed it into the transform.

**3.3 Grow surfaces from their trigger.** Popovers and dropdowns scale from the trigger's
corner (Radix exposes `--radix-popover-content-transform-origin`. Use
`origin-(--radix-popover-content-transform-origin)`). The approve/confirm tray should
"unfold from the interface itself" [FV].

**3.4 Persistent components never re-animate.** "If a component occupies a space and will
persist in the next phase, it should remain consistent" [FV]. The transport dock, sidebar
and the active track header are not part of route transitions: put them outside the
animated outlet. A track card going Library → Studio should *travel* (same element via
`view-transition-name: track-<id>` or Motion `layoutId`) instead of fading out and
duplicating itself.

**3.5 Morph text instead of replacing it.** Continue → Confirm keeps the shared "Con" and
blurs only the rest [FV]. Use *text morph* (180ms blur, 240ms width): "Separate" →
"Separating…", "Copy link" → "Copied". Counts in labels update in place ("Export 4 stems" →
"Export 5 stems"). Empty states keep most of the sentence and change only the part that
differs.

**3.6 Morph icons; rotate when it's the same shape.** Build icons from **exactly 3 SVG lines**.
Unused lines collapse to an invisible centre point (`{x1:7,y1:7,x2:7,y2:7}`, `opacity:0`) [MI].
Shapes that are rotations of each other (arrows, chevrons, plus↔cross at 45°) *rotate*
(90° steps) and never interpolate coordinates. Use for play↔pause, X↔back, plus↔cross,
expand/collapse chevrons. Play is a 3-line triangle. Pause collapses one line and splits
the other two [MI].

**3.7 Show where the work went.** After submitting a separation, the dialog's spinner should
fly to the Library row / nav item where the job now lives [FV: the spinner moves into the
bottom nav]. Retrying or bumping priority animates into the original job row.

**3.8 Carry the amount through money flows.** Credits: the number the user picked visibly
travels from selector to confirm screen to receipt, so "the amount entered is the amount
being sent" [FV]. A glitchy animation in a money flow "erodes trust" [FV]. Payment screens
need the most polish.

**3.9 Animate reorganisation.** Grouping/sorting the library or reordering stems animates
items into place (FLIP / `layout`). Without it "intent and outcome become much less clear…
digital whiplash" [FV]. Drag-to-reorder lanes: smooth drag plus stacking animation [FV, after Things].

**3.10 Change shape rather than swap panels.** The transport dock morphs: picking loop mode
reshapes it into loop controls, minimising it rolls it into a pill with the current state
inside. "Every state morphs smoothly into the next" [DW]. Docked bars enter from their own
edge, inset 20px [DW].

**3.11 Motion must feel fast.** Thoughtful motion "can enhance clarity and feel just as fast"
[FV]. Keep the 150/250ms budget. Nothing a user triggers often goes past 300ms (except
emphasis moments).

---

## 4. Live values feel like one breathing thing [LL]

**4.1 Lerp toward targets; never jump.** Meters, playhead zoom, waveform scale, BPM/level
readouts and the credit balance chase their target at **8% per frame**
(`cur += (target - cur) * 0.08`) in **one shared rAF loop**. Axis/range, labels and badges use
the same lerp so everything moves together.

**4.2 Snap outward, ease inward.** If data exceeds the visible range (a loud peak, zoom-to-fit),
expand the range instantly so nothing gets clipped. Shrink it slowly with the lerp.

**4.3 Don't push 60fps values through React.** Playhead position, timecode and meters update via
refs / direct DOM writes (`el.style.transform`, `el.textContent`) or canvas. Never `setState`
per frame. Waveform lanes are `<canvas>`.

**4.4 Loading → data is a morph.** Lanes waiting for stems show a *breathing* flat line, which
morphs into the real waveform when peaks arrive. If data never arrives, fall back to a quiet
empty state with custom text. Paused means frozen display, while data keeps arriving and it
catches up on resume.

**4.5 Direction indicators fade out fully before the new one fades in** (up/down/flat arrows,
gain-change hints). No cross-overlapping glyphs [LL]. Scrubbing a value flips its arrow
along with the number [FV, price chart].

**4.6 Theme from one colour.** Each stem has one hue. Derive line, fill gradient, glow and
badge from it in HSL rather than hand-picking variants [LL].

**4.7 Stress-test motion** with ugly data: rapid reversals, spikes on flat lines, irregular
gaps (1–3s quiet, then 40–80ms bursts) [LL]. Real separation progress is bursty.

---

## 5. Delight through selective emphasis [FV, HK]

**5.1 Delight-Impact Curve: the rarer the action, the more delight.** [FV]
- *Rare* (first separation finished, first purchase, finishing a backup/export of a whole
  project): a real moment, like a short confetti burst or success check (500ms, 8px blur, rotate
  from 80°, path draw), plus a sound.
- *Occasional* (QR/share screen, empty library): a hidden easter egg, e.g. an animated arrow
  pointing at "Add a file" in the empty state [FV: the in-app browser's first empty state].
- *Constant* (play/pause, scrub, mute/solo): only tiny details. Thousands separators slide
  as you type an amount [FV]. Mute/solo glyphs morph. Nothing that delays.
- Over-limit easter egg: entering more credits than allowed gets a playful (not angry) reaction [FV].

**5.2 Polish everything to the same level.** "Users notice when parts of an app are less polished…
like a fancy restaurant with a dirty bathroom" [FV]. Settings, 404, error, billing-history and
empty states get the same care as the Studio.

**5.3 Sound is part of the design** [HK]. Short UI sounds for job-complete, delete and purchase.
Design the interaction first, then time the sound to it. Respect a mute setting and
never play over the user's audio unprompted.

**5.4 Show presence and urgency.** Toasts that auto-dismiss draw a border/progress that
counts down their lifetime [HK]. Running jobs show live state (shimmer text, not a frozen
label).

**5.5 Friction goes where it counts.** Pause before consequential actions (bulk delete, large
credit spend) with an extra confirm step and a hold-to-confirm or typed name. Keep everyday
actions instant [HK: signing your name before chatting with strangers].

**5.6 Destructive items "go somewhere".** Deleting a project/stem can tumble into a trash
target with a satisfying sound [FV]. Rare action, so a high-delight slot.

---

## 6. Surface-by-surface checklist

**Library**: row hover `transition-colors duration-150`. New items enter with *texts reveal*-style
stagger (40ms, 12px, 3px blur, 500ms) and exit with a 150ms fade + 0.98 scale.
Loading rows use *skeleton reveal* (1000ms pulse → 400ms cross-fade + 2px blur). Sort/group
animates layout (3.9). Empty state: constant sentence plus an animated pointer to Add.

**Upload + stem picker dialog**: shadcn `Dialog` with modal timing (§7). Steps per 2.3–2.5,
height animates between steps. Stem chips toggle with a 150ms colour + check draw
(*checkbox check*: box 150ms, draw 350ms). The CTA label text-morphs ("Separate 2 stems" →
"Separate 4 stems" → "Separating…"). On submit, the spinner flies to the Library row (3.7).

**Studio**: lanes on canvas with lerped meters (§4). The transport dock is persistent (3.4) and
morphs shape (3.10). Play/pause is a 3-line morph icon (3.6). Mute/solo/arm change state in
**150ms with no bounce**: the button fill and label switch, and the lane fades to 35% (solo: every
other lane does), smooth-out, no scale or overshoot. Gain ramps over 10ms on the audio clock so it
never clicks. (This replaces the earlier *toggle* recipe, 350ms with a double bounce; see motion
board 05, "Mute / solo".) The chord lane label swaps via *text states swap* (150ms, 4px, 2px blur)
when the chord changes. View switcher (Mix / Chords / Lyrics) uses *tabs sliding*.
Keyboard shortcuts appear in every tooltip [DW]. Below 680px, docked toolbars rotate to a
vertical edge rail and drop secondary controls [DW].

**Credits / purchase**: balance uses *number pop-in* (only changed digits move, via `data-same`).
A purchase completing uses *spinning counter* once (1400ms reel, 90ms stagger) plus the success
check. Pack selector is a *tabs sliding* pill. The chosen amount travels through confirm (3.8).
Buy button text-morphs "Buy 500 credits" → "Buying…" → "Done".

---

## 7. transitions.dev usage [TD]

**What it is:** *not* a component library and *not* a shadcn registry. It's a collection of
copy-ready **CSS transition snippets** (each namespaced under `t-*` classes, driven by
`.is-open` / `.is-closing` / `data-*` state, with tiny vanilla-JS orchestration where needed),
plus a **shared motion-token `:root` block**, an **npm CLI** that copies recipes into your repo,
an **agent skill** (Claude Code / Cursor / Codex), and **Motion Agent**, a CLI that scores and fixes
motion. 43+ transitions on the site, ~32 free via the CLI. Pro recipes (confetti burst, gooey
plus menu, card stack hover, drag & drop with physics, organic shimmer, image open tilt, spinner
to check morph, delete with smoky dissolve, image generation placeholder…) need a paid account
and ship CSS + React + TS.

### Install

```bash
# Agent skill (recommended: the agent picks and adapts the recipe for you)
npx skills add Jakubantalik/transitions.dev
npx skills add Jakubantalik/transitions.dev -s transitions-polish   # aligns existing motion to the token scale

# CLI: copy raw recipes into ./transitions/ (override with --dir <path>)
npx transitions-dev list
npx transitions-dev add modal                # one free recipe, no account
npx transitions-dev add --free               # all free recipes
npx transitions-dev login && npx transitions-dev add --pro   # Pro

# Motion audit (local, deterministic, scores 0–100, proposes fixes as diffs / PRs)
npx transitions-agent
```

Skill commands (type them to the agent): `transitions reveal` (list), `transitions review`
(audit, read-only), `transitions apply [name]` (install best fit), `transitions refine`
(map hard-coded durations/eases to tokens).

**Free slugs:** card-resize, number-pop-in, notification-badge, text-states-swap, menu-dropdown,
modal, panel-reveal, page-side-by-side, icon-swap, success-check, avatar-group-hover,
error-state-shake, input-clear-dissolve, skeleton-reveal, shimmer-text, tabs-sliding, tooltip,
texts-reveal, card-tilt, plus-menu-morph, accordion, toast, like-button, learn-more-hover,
checkbox-check, spinning-counter, toggle, thinking-states, reasoning-stream, streaming-text,
matrix-loader, banner-stacking. (The skill also has text-morph, text-swap-soft, donut-chart.)

### Integration rules for this stack

1. **Watch the token name clash.** `_root.css` defines `--ease-out: ease-out` and
   `--ease-in-out: ease-in-out` on `:root`. That overrides Tailwind v4's `--ease-out` /
   `--ease-in-out` theme variables and silently changes the `ease-out` / `ease-in-out` utilities.
   Import only the per-recipe `:root` vars you need, or delete those two lines (§0 uses
   namespaced names instead).
2. **Keep each snippet verbatim**, including `will-change`, the explicit property list and the
   `prefers-reduced-motion` block. Don't collapse it into `transition: all`.
3. **Radix/shadcn unmounts on close.** The `.is-closing` + `setTimeout` pattern assumes the node
   stays mounted. With Radix, either (a) keep it as **keyframe animations** keyed on
   `data-[state=open]` / `data-[state=closed]` (Radix Presence waits for `animationend`), or
   (b) use `forceMount` and toggle the `t-*` classes yourself. (a) is preferred.
4. **Always reflow before replaying** (`void el.offsetWidth`) for number pop-in, text swap,
   success check and shake.
5. Tabs pill: place it on first paint and on resize with `transition: none`, then restore.
   Otherwise it slides in from x=0.

### Which transition for what

| Need | Recipe | Values | Tailwind / shadcn implementation |
|---|---|---|---|
| **Dialog open/close** (upload, stem picker, confirm) | `modal` | open 250ms, close 150ms, scale 0.96 both ways, `cubic-bezier(0.22,1,0.36,1)`, centre origin | On `DialogContent`: `data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-96 data-[state=open]:duration-250 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-96 data-[state=closed]:duration-150 ease-smooth-out motion-reduce:animate-none` (tw-animate-css). Overlay: fade only, same durations. Step-to-step height inside: `card-resize` (300ms). |
| **Page / route change** | `page-side-by-side` | 250ms slide + 250ms fade, 8px, 3px blur, smooth-out, direction-aware | Animate the outlet's *sections*, not a wrapper around persistent chrome. Enter: `translateX(8px*dir)`, `opacity 0`, `blur(3px)` → 0. Exit mirrors it. Use the View Transitions API (`document.startViewTransition`) or Motion `AnimatePresence mode="popLayout"`. Shared track card uses `view-transition-name` (3.4). |
| **List item enter/exit** (library rows, job queue) | `texts-reveal` (enter) + `skeleton-reveal` (loading→loaded); `banner-stacking` for a job/notification stack | enter 500ms, rise 12px, 3px blur, 40ms stagger; exit 150ms fade (+0.98 scale); skeleton pulse 1000ms → reveal 400ms, 2px blur | No dedicated list recipe exists: enter = `texts-reveal` values, `style={{animationDelay: i*40+'ms'}}` capped at ~8 items. Exit fast. Surrounding rows close the gap with layout animation (`card-resize` timing 300ms). |
| **Toast** | `toast` (+ `banner-stacking` for >1) | open 350ms, close 250ms, rise 16px, scale 0.97, blur 2px, smooth-out; stack: peek 12px, depth scale 0.06, fade 0.4, max 3 deep | With sonner, set the toast className to these keyframes or keep sonner's stacking and match durations/ease. Add a lifetime countdown border (5.4). |
| **Popover / dropdown** | `menu-dropdown`; `tooltip` for hints | dropdown open 250ms from 0.97, close 150ms to 0.99, origin = trigger corner; tooltip 80ms delay, 150ms in from 0.98, **50ms out**, 160ms travel between triggers | `DropdownMenuContent`/`PopoverContent`: `origin-(--radix-dropdown-menu-content-transform-origin) data-[state=open]:zoom-in-97 data-[state=open]:duration-250 data-[state=closed]:zoom-out-99 data-[state=closed]:duration-150 ease-smooth-out`. Tooltip: `delayDuration={80}` on the first hover, `skipDelayDuration` so moving between triggers is instant. When the trigger *becomes* the surface (FAB), use `plus-menu-morph` instead. |
| **Number / credit counter** | `number-pop-in` (routine updates); `spinning-counter` (purchase landed) | pop-in 500ms, 8px, 2px blur, 70ms stagger on last 2 digits, `cubic-bezier(0.34,1.45,0.64,1)`, unchanged leading digits stay still (`data-same`); reel 1400ms, 30px cell, 3px blur, 90ms stagger, `cubic-bezier(0.16,1,0.3,1)` | Split the formatted string into `<span class="t-digit">` with `tabular-nums`. Key spans by `value` so React remounts the changed digits. Direction: `--digit-dir-y: 1` when up, `-1` when down. For values that change because the *context* changed (currency, period) use `text-swap-soft`. |
| **Tab switch** (Mix/Chords/Lyrics, pack selector) | `tabs-sliding` (indicator) + `page-side-by-side` (content, directional) | pill 250ms smooth-out on `transform` + `width` | shadcn `Tabs`: one absolutely positioned pill, measured from the active trigger (`offsetLeft`, `offsetWidth`) and set via `style.transform` / `width`. Content slides in from the side of the tab you picked (3.2). |

Also useful: `icon-swap` (250ms, scale from 0.25, 2px blur) when a true 3-line morph (3.6)
isn't worth it; `text-states-swap` (150ms, 4px, 2px blur) for unrelated labels
("Processing" → "Done"); `text-morph` when the labels share letters; `shimmer-text` /
`thinking-states` for "Separating vocals…" status lines; `error-state-shake` (**4px**, 80/60/60ms
segments, 3s auto-revert; the wrong-code field uses the same token) for invalid URL/file; `success-check` for job complete;
`accordion` (250ms, grid-rows, chevron `scaleY(-1)` flip) for collapsible settings.

---

## 8. Working loop with agents [AN, AG, MI]

- **Point, don't describe.** Run Agentation in dev to click elements, pause CSS animations
  mid-transition, and paste selector-precise feedback to the agent:
  `npm i -D agentation` → `{process.env.NODE_ENV === "development" && <Agentation />}` in the root layout.
- Agents optimise for "works", not "feels right" [MI]. A human has to play with every
  transition. Build a small sequencer/playground page to cycle through states.
- Run `npx transitions-agent` before merging UI work. Target a motion score of 75 or more.
