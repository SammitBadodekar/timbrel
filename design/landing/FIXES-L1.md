# Landing L1 → L2 fixes (merged from GPT-6.2 Sol at 7.7 and Opus 5.5 at 8.5; target 9.5 per section)

The original spec is `design/landing/BRIEF-BUILD.md`, and all of its constraints still apply:
- Work only in `apps/web`.
- Don't commit or deploy.
- Use the stageshow skill: rehearse with `--gate` until it prints `rehearsal passed`.

Re-shoot every screenshot into `design/review/landing/v2/` using the same file names as v1. Take poster frames only after any animation has settled.

## Global
- **Type discipline.**
  - The Instrument Serif italic appears **only** in the hero H1 ("part.") and the final CTA. Remove it from "parts" and "want to hear?".
  - Geist Mono is for numbers, units, keys and time **only**. Prose and labels use Inter Tight, for example "Separated just now · your upload", "First song free…", "Credits refunded" and "© 2026 Timbrel".
  - Bento card titles use one style: Inter Tight 28/32, −0.02em. The big "60" numeral is the only exception.
- **Colour means sound.** Never use an invented tint. Sub-stem tints must be derived from their parent stem and labelled. The strings stem is `#0AA2C0`.
- **Entrance motion.** Use transitions.dev texts-reveal values: 500 ms, 12 px rise, 3 px blur, 40–70 ms stagger. The CTA is visible on first paint, so it never waits behind a 700 ms rise.

## Nav and hero
1. **Copy.**
   - Sub-line: "Turn a song into up to 12 separate tracks. Solo your part, slow it down, and play along."
   - The note under the CTA is Inter Tight 13 px text-3: "No card required · your first song is free".
   - Move "Upload audio or paste a Spotify link" to the Split section intro.
2. **Prism.**
   - **Exit points.** Space the exit points evenly along the right face, at about 18–82% of its length. Keep at least 14 px between ray centres until the elbows. Bass and synth currently merge and synth exits at the corner; neither may happen. Nothing crosses.
   - **Centring.** Centre the fan on the prism centroid with a lane pitch of about 64 px, and align the middle of the lane stack with the middle of the text column.
   - **Beam.** Match the app's sign-in hero (`design/review/r10/01-sign-in.png`; the latest Pen version is landing in `r11/`):
     - Input-beam bars stand perpendicular to the beam and taper into the glass.
     - Ray energy is continuous at the exit face: the bars start 8–10 px thick, dip to about 4 px, then grow.
     - Bars are spaced by arc length, so they never stack on the curves.
     - The bands inside the glass are at most 60% opacity.
   - **Ray order.** Keep the current spectral order of the rays (vocals, guitar, piano, drums, bass, synth); this is the founder's prism look.
   - **Reveal.** The beam travels into the prism first (~400 ms), then the rays fan out with a 60 ms stagger. Pause the flow and pulse when the hero is off-screen (IntersectionObserver).
3. **Layout.**
   - Keep two columns down to **960 px** (about a 44/56 split with a 24 px gap, H1 about 64 px), and stack only below 900 px.
   - At 820 px, cap the stacked art at about 560 px wide.
   - Keep the nav anchors visible down to 960 px. Below that, use a 44 px menu button that opens How it works, Practice, Pricing and FAQ.
4. **Fold.** Cut the hero's bottom padding so the Split demo's window chrome peeks in at 1440×900.
5. **Mobile.**
   - The prism keeps its stem labels: either a compact two-line legend under the art in ray order, or short labelled lanes.
   - "See how it works" becomes a text link with an arrow, not a second full-height button.

## Split demo (the page's proof; make it unmistakable)
1. **Opening beat.** About 600 ms of `Night drive.mp3` entering the frame from an upload.
2. **Selection.** Start with **6** selected, so a single tap on a 7th chip teaches the jump to 2 credits. Let the cost change register for one beat (about 400 ms) before separation starts.
3. **Animate the split.**
   - During "Separating…", a stem-coloured scan line sweeps across the grey mix, with a shimmer-text label.
   - On completion, the grey waveform **flies apart** into its lanes (FLIP, 400 ms, smooth-out, 40 ms stagger), rhyming with the prism. It must not be swapped out.
4. **Result.**
   - Show **all** lanes in the same frame: the 7 named lanes plus "Other · remaining audio". Fold the picker into a short summary row ("7 selected · 2 credits") so they fit.
   - Each stem gets its own envelope: sparse transients for drums, a sustained body for bass, and gaps between phrases for vocals.
5. **End.**
   - Hold the result: a stable end frame with no rewind.
   - The cursor rests on "Open mixer". If it clicks, hand off to the Practice demo's first frame with the same window and title; never rewind as the effect of a click.
   - Add a real **"Replay"** control outside the faux UI.
   - The poster, the reduced-motion frame and the pre-hydration frame all show the full result.
6. **Crop.** Remove the empty space under "Balance after".

## Practice demo
1. **Story.**
   - Start near the end of the chorus.
   - Solo Bass. The other lanes dim with a lerp over about 150 ms, not a cut.
   - Select Chorus: the loop **grows** from that section's left edge over 250 ms.
   - Set speed to **80% in one action**; tempo and speed update together in fixed-width tabular cells with a short readable swap, so no partial numerals show.
   - Show one clean loop wrap, with the playhead and timecode driven by the shown tempo.
2. **Naming.** Use "Loop · Chorus" everywhere: the ruler badge, the transport and the idle state.
3. **Playhead vs loop edges.**
   - Loop edges are 1 px lines at 40% opacity with a 6 px tinted fill.
   - The playhead is 2 px at 100% with a 6 px cap.
   - Snap the loop's right edge to the bar-13 gridline, and inset the active chord chip 4 px.
4. **Header chips.** Reserve the TEMPO chip's width so "· ORIG 92" fading in (text-states-swap) causes no layout shift.
5. **Cues.**
   - Show "Next · F in 2 beats" beside the chord row.
   - The compact (390) header keeps "A min · 74 BPM".
   - The section copy claims only what the demo shows.
6. **Mobile.** Use the same compact framing system as the other demos (see Mobile).

## Spotify link demo
1. **Fix the count bug.** The count currently renders as "2 ¦ songs" or "2 5 songs".
   - Render the number in one tabular-nums span, and roll only the changed digit inside a fixed `1ch` cell with `overflow: hidden`.
   - Or keep it static at "24 songs" and change it to "25 songs" once the match is ready.
2. **The resolved track is the subject.**
   - Crop tighter, about 70% width centred on the header and import row, so paste-and-resolve fills the frame.
   - The matched row shows artwork, title "Slow Season", artist "Harbor Lights", "Matched on Spotify" with a small link glyph, and "Ready to split", plus a visible **Choose stems** button, also on mobile.
   - For the artwork, use the app's **mono dot cover** (an unseparated song has no stem colours yet) or a neutral cover, revealed skeleton → 400 ms crossfade.
   - Show at most one row of fully rendered cards behind it. No trailing skeletons, and no half-cut second row.
3. **Story end.** The cursor clicks **Choose stems** and the picker tray unfolds from the row.
4. **Tray motion.** The tray opens in 250 ms from the "Paste a Spotify link" button (origin-aware) and closes in 150 ms toward the row, which is faster than the open. The new row enters with card-resize (300 ms), pushing the grid down.
5. **Mobile.** Tap a **"Paste link"** button; don't show ⌘V inside phone chrome.
6. **Fallback copy.** Add to the section copy or the FAQ: "If Timbrel can't find a match, upload the audio file."

## Details / bento
1. **Lead card.**
   - Merge "60 parts" and "Split a stem further" into one lead card: **"60 parts. Pick up to 12 per song."**
   - Show three fully visible groups: "Vocals · Lead / Backing", "Guitar · Lead / Rhythm", "Drums · Kick / Snare / Cymbals".
   - Use sub-stem tints derived from each parent. If you keep a marquee anywhere, widen its edge masks to 64 px and never start mid-word.
2. **Speed card.** Lead with **"About a minute per song"** and show one progress row. The "Waiting for a GPU" line text-swaps to "Moved to GPU 2 · starting" (150 ms). Text is 12 px, and the active stage uses text-2.
3. **Refund card.**
   - A compact aligned ledger of "−2 credits", "+2 credits" and "Balance 12 credits", with number-pop-in on the balance only (the one rare delight here).
   - The failed-job card sits fully inside with 24 px insets, beside the ledger. Nothing bleeds out, on desktop or at 390.

## Pricing
1. **Remove the coloured credit meter.** It uses invented tints and repeats the rule.
2. **The rule as one compact line above the cards.**
   - "1–6 stems · 1 credit" and "7–12 stems · 2 credits".
   - Directly below: "First song free. Failed splits refunded."
   - Add the example "vocals + drums + bass = 1 credit".
3. **Pack CTAs.**
   - Studio's primary button: "Get Studio · $36". Practice's secondary button: "Get Practice · $12".
   - Under the cards, in text-3: "Your first song is free either way · both packs include the full mixer and stem export".
4. **Studio emphasis.**
   - A 1 px `#f4f2ec` ring at 18% on the inside edge, and a surface about +3% lighter.
   - The badge reads "Best value · $0.30/credit".
5. **Mobile.** Packs come first, before any explainer. Prices stay static, with no pop on scroll.

## FAQ and footer
1. **Order.**
   - Lead with "Can I use a Spotify link?" (include the no-match fallback), "Which files can I upload?" and "Can I export stems to my DAW?".
   - The credit answer starts: "1–6 stems cost 1 credit. 7–12 cost 2."
   - Remove questions the page already answers.
   - Open the first item by default.
   - The left heading column is `position: sticky`.
   - Collapsed rows are 52–56 px.
   - The open and close motion is 250 ms and 150 ms, immediate under reduced motion, and the plus rotates to ×.
2. **Closing CTA.** Within 96 px of the FAQ, bring back a compact prism or the six stem lanes (about 120 px tall, about 30% opacity, pulsing at 92 bpm) so the page ends where it began.
3. **Footer.**
   - Add 48 px of top padding.
   - Tagline: "Split the song. Play your part."
   - A text-3 13 px link row: Terms (`/terms`), Privacy (`/privacy`), Refunds (`/refunds`) and Contact. Use a `SUPPORT_EMAIL` constant in `src/lib/site.ts` with a `TODO` value, and use it for Contact.
   - **Don't write legal text.** Leave the pages for the founder and list them in your reply as pending.

## Mobile (390)
- **Framing.** Remove the faux status bar and phone shells. All three demos use one consistent compact window framing with a 12 px inner gutter, about 400–460 px per panel.
- **Key state.** Show the key state of each demo on entry: Split shows the result, Practice shows the soloed lane and loop, and Link shows the matched row with Choose stems. Put a real "Play demo" control below each stage.
- **Taps.** Show the tap at the control that changes with a local highlight or ripple.
- **Length.** Target a much shorter page than the current 8,393 px.
- **Motion.** Hero rise is 400 ms / 8 px. `client:visible` demos start only when 50% visible.
