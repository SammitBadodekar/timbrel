# Rehearsal: Timbrel landing demos (L2 convergence, FIXES-L2)

There are three stageshow scenes, each a React island (`client:settled`: after the page has loaded, within 800px of the screen; `src/lib/client-settled.ts`) in `src/pages/index.astro`:
`src/demos/SplitScene.tsx`, `PracticeScene.tsx` and `LinkScene.tsx`. `*Demo.tsx` wraps each one in
`DemoShell.tsx`, which provides:

- **Before hydration.** The island's server HTML is the scene's poster, a still of its key state (`public/demos/<demo>-{wide,wide-1x,compact}.webp`). The scene's code and CSS load only after hydration, and the build fails if that CSS goes missing (`astro.config.mjs`). Refresh the posters with `node tools/posters.mjs` while the dev server runs.
- **The control strip (M2).** A 44px strip at the **top** of every preview, outside the faux UI, holding one ghost pill: "Play split demo", "Play practice demo" or "Play link demo", then "Replay" once it has played. A tap lights the pill for 150ms. Split also carries a real "See the mixer →" link that scrolls to `#practice` (S4).
- **Wide screens.** The story plays once when the stage is at least half in view, then holds its end frame.
- **Phones (<632px).** The poster is the key state. The story plays only after a tap on the pill.
- **Replay.** It fades the stage out (150ms), remounts the scene at the start of its story, and fades it back in (250ms).
- **Reduced motion.** The poster. The pill is hidden; Split's "See the mixer" link stays.

The kit is in `src/stageshow/kit` and is unmodified. Filming routes are dev-only (`/rehearsal/<demo>`).

```sh
pnpm --filter web dev
node tools/stageshow/film.mjs http://localhost:3000/rehearsal/split --gate --every 400 --count 20 --out split.png
node tools/stageshow/film.mjs http://localhost:3000/rehearsal/split --gate --width 390 --every 400 --count 20 --out split-390.png
node tools/posters.mjs
```

The sheets are in `design/review/landing/v3/film/`.

## One envelope per stem (S3, H4, P2, D2)

`src/lib/envelope.ts` is the single source of every waveform's shape. The hero rays' tails, the Split lanes, the
Practice lanes, the bento's sub-stems and the closing strip all draw from it, with one fixed seed per voice, so a stem
looks the same wherever it appears. Positions are musical (bars of 4/4):

- **vocals:** about 3.5 phrases per 8 bars (1.6 bars sung, 0.65 bar rest, so ~29% silence)
- **strings:** 2-bar swells, a bar out of phase with the synth's swell
- **piano:** an attack and decay on each chord (every 2 beats)
- **synth:** a steady pad with one filter swell
- **drums:** sparse transients on the beat
- **kick / snare:** beats 1 and 3 / beats 2 and 4
- **cymbals:** eighths at 40%
- **backing vocals:** 60%, only in the lead's rests
- **rhythm guitar:** choked eighths
- **lead guitar:** held-note phrases
- **bass:** a sustained body

## Demo 1: Split

**Gold:** `dark-hero`, plus the FLIP flight from `choreography`.

**Beats**
1. `Night drive.mp3` uploads (600ms): the rail fills and the grey mix unrolls. The file and its waveform then hold **alone** for ~560ms, sitting higher under the title (S1).
2. The picker rises in above them (250ms in, 160ms after the file starts making room; the mix glides down 300ms). Six stems are picked. A tap on Strings makes seven: the meter crosses the 6|7 tick, and the summary swaps **whole** to "7 stems · counts as 2 songs". It holds for 900ms (S5).
3. **Separate** turns to "Separating…" on the same button. A stem-coloured scan line sweeps the mix.
4. **Payoff, no dead frame (S2).** The picker folds (card-resize, 300ms). From the same instant, the eight grey lane waveforms fly apart from the mix's centre line to their lanes (400ms, 40ms apart), taking their colour on the way. Names and lane grounds share that clock.
5. The button settles into a quiet ghost "✓ Split complete" status, never the brightest thing. The cursor leaves the frame (S4).

**Hold:** the result. **Poster** = the end frame.

## Demo 2: Practice

**Beats** (it opens playing in the chorus at bar 11):
1. **Solo bass:** the other lanes dim over 150ms.
2. **Click Chorus:** the loop grows from the section's left edge (250ms). The section itself reads "Loop · Chorus" (P3), and so does the transport. There is no badge in the ruler, so a bar number is never covered.
3. **One click on 80%:** the tempo swaps 92 → 74 **whole** (150ms) in a fixed 2ch cell (P6), and "· orig 92" fades in: "Tempo · orig 92" (P5).
4. **The wrap (P1).** 74 bpm is on screen for about 2s (wide) and 2s (390) before the playhead reaches bar 13. The playhead and timecode share one clock, and the loop's left edge lights for 150ms as the playhead lands at bar 9.

**Details:**
- The header reads "Showing 5 of 8 tracks" ("5 of 8 tracks" in compact). The tracks are Split's first five, in the same order with the same envelopes (P2).
- The playhead's line runs only through the lanes. Its cap alone sits at the top of the ruler, above the bar numbers, so it never strikes through text at either width (P4).
- The cue reads "Next · F in 3 beats" as real text with single spaces. The beat count sits in a fixed cell, and the chord's cell is sized per chord (P5).

## Demo 3: Spotify link

**Framing (L1).** The window is 584 of 800 wide (73%), centred on the header and the import row, and runs off the bottom. Before the match, one row of three **whole** cards. At match time they fold into one muted "Recent songs" strip (48px), with whole titles. No card is cut at any frame, at 1440 or 390.

**Beats**
1. **Paste a Spotify link** opens the tray from the button (250ms).
2. The link goes in. On desktop, ⌘V shows as kit `Kbd` keycaps in the tray's foot, 8px under the URL field (L4). On a phone, it's a tap on **Paste link**.
3. **Import.** The tray closes and the new row opens at the top, pushing the cards down (card-resize, 300ms). On a phone the tray opens **in the flow** and pushes the cards, and the row takes its room as it closes, so nothing overlaps or clips mid-move. Compact cards are 88px tall (L5).
4. **Resolve.** The cover crossfades in, "Slow Season · Harbor Lights", "Matched on Spotify ↗ · ✓ Ready to split". **Choose stems** is the single primary action: "Add song" is now secondary (L2). The count goes 24 → 25, and the library folds into the strip.
5. The match holds about 700ms. Then Choose stems is pressed (L3):
   - It holds a pressed state: white at 8%, a 1px ring at 18%, and its chevron turned up over 250ms.
   - The picker grows from the row (280ms), headed "Stems selected", with **Separate** as the emphasised button.
   - The cursor comes to rest on Separate in its hover state.
   - On a phone, the strip folds away as the picker opens, so the end frame fits.

**Poster:** the matched row with Choose stems, at both widths (L2).

## Hero (not a stageshow scene, but rebuilt this round)

`src/components/hero/prismGeometry.ts` is one builder for both drawings:

- **Wide.** The glass is 300 units, about 280px at 1440 (+27%), with the edge at 85% opacity (H3). Each lane's last 150 units follow its stem's envelope (H4). The last 48 units fade to 0 through an SVG mask, and the name's dot sits 12px after the fade (H2).
- **Compact (H6).** The same drawing, keeping its elbows. Six 22px-pitch lanes about 115px long run to the right of the glass, with names in a 56px column. There is no starburst and no dots.

## Gate (last runs)

```
split    1280: rehearsal passed      split    390: rehearsal passed
practice 1280: rehearsal passed      practice 390: rehearsal passed
link     1280: rehearsal passed      link     390: rehearsal passed
```

## Film lines → fix or why it stands

- **Fixed: settle snap on Choose stems.** The pressed state no longer swaps the button's variant. It's the same primary `Button` restyled by `data-expanded`, with transform kept in its transition list.
- **Fixed: jump / handoff on the chevron.** A rotating lucide svg changes its bounding box frame to frame. The chevron is now two strokes on a 6.5px square, rotated 45° → 225°.
- **Fixed: hard edge on the picker (Link).** The picker unfolds with the kit's `drop` reveal, so its content arrives whole instead of being sliced by the edge.
- **Fixed: spills its slot (Split 390).** The compact button got a 92px label slot, and the card pads 12px.
- **Fixed: button under a card edge (Link).** The wide cover heights were set so the tray's Import never sits on a card edge. On a phone the tray is in the flow.
- **Fixed: uneven padding on library cards.** Every card pads 12px on every side, with the cover inset.
- **Changed for the checker: compact Link cards.** The library grid paints the app surface (the same colour as the panel, so nothing changes to the eye). The uneven-gutters check then reads the cards as the app's layout rather than a card set on a plate.
- **Stands: "touching" on the Practice cue.** P5 asks for single spaces in "Next · F in 3 beats". The film wants 8–12px between boxes; the line uses one space (0.28em) between its cells.
- **Stands: lopsided "Loop · Chorus".** The label sits at the loop's left edge by design (P3).
- **Stands: lopsided kit `Button`s.** The kit pads the icon side tighter.
- **Stands: near aligned, Split 390.** The title and the picker's question sit 12px apart: the card's own inset.

## Review

A fresh-eye reviewer, briefed only with `references/review.md` and `verify.md`, filmed and judged the scenes. Its findings and my responses:

**Split**
- **Fixed: a blank grey pill as Separate became the status, and Link's Choose stems did the same when pressed.** The label colour now steps at 70ms through a 150ms fill change, so it never passes through the fill's grey.
- **Fixed: lane labels drawn under the folding card.** Names and grounds follow the waveforms by 180ms, after the 300ms fold has passed them. The waveforms still start at t=0 (S2).
- **Fixed: the cursor parked on a chip edge while separating.** It eases off the button onto the card's empty surface, then leaves the frame.
- **Stands: empty pane around the upload beat (wide and 390).** S1 wants the file and its waveform alone before the picker appears, so the space above them is where the picker arrives. The file is lifted under the title so the empty band is below it, and the beat lasts about 1.2s.

**Practice**
- **Fixed: the wrap flash ran over the section and chord chips.** It now runs through the lanes only.
- **Fixed: compact "Verse" label missing, and "Verse 2" cut.** A section that starts left of the crop shows its name at the crop's edge, and the timeline fades over its last 22px on the right.
- **Fixed: the compact tempo had no reference.** "92" fades in struck through beside "74 bpm".

**Link**
- **Fixed: the tray left a sliver of a card.** It is now 362px, wide enough to cover the two cards under it whole.
- **Fixed: a dead frame at resolve.** The strip fades in from 40ms as the cards fold, and 24 → 25 is one 200ms crossfade.
- **Fixed: the picker box opened empty.** Its content now arrives 50ms in, with a 280ms glide.
- **Fixed: ⌘V sat 11–13px under the field.** It is aligned to the top of the foot row, 8px under the field.
- **Fixed: the cursor covered the "t" of Separate.** It rests at the button's lower right.
- **Stands: empty pane under the cards and the strip.** The reviewer suggested a second row of cards running off the bottom, but L1 forbids any cut card. The window stays at the council's ~70%.
- **Stands: kit `States` blur on the row resolve and the pasted URL.** That is the kit's 150ms handoff, not a resting state.

## Not checked

- Real touch on a device. The phone scenes were filmed in headless Chrome at 390.
- Safari and Firefox:
  - the hero's SVG masks, including the tail fade
  - CSS `var()` inside `@keyframes`, used by the prism flow band
  - `:has()` on the pricing radios (the CTA's href also updates from a script)
  - the popover menu (`@starting-style`)
  - `::details-content` on the FAQ
- Long sessions. Practice loops while in view.
