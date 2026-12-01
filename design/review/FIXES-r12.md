# Round 12: final checklist (CONVERGENCE)

This is the **last fix pass**. Every item has an ID. In the verification round, each reviewer checks only that their own IDs are done. G = GPT-6.2 Sol, O = Opus 5.5, B = both. When the reviewers disagreed, the resolution below is final.

Working rules are in `FIXES-r8.md` (top section) and the earlier tokens in r9/r10/r11. Touch only your frames, export, and look at the export. Exports go to `design/review/r13/` with the same file names.

## Token changes (apply wherever you touch them)
- **T1 (O).** Rhythm/second guitar `guitar-2` becomes **`#FFD98A`** (was `#FFC24D`). Lead guitar stays `#F2A100`.
- **T2 (O).** Error-shake amplitude is **4 px** (80/60/60 ms). The mixer/motion agent updates DESIGN-PRINCIPLES.md to match.
- **T3 (B).** One "Open" affordance everywhere: **"Open mixer →"**. "Refills" everywhere, never "Resets".

---

## A · Sign-in frames `UWFDn`, `E4yFQ`, `GJeuz`
- **A1 (G+O) · Demo controls.**
  - Play/Pause lives in the demo header beside the timecode. The timecode is `0:14 / 1:00` (thin spaces) at `#8D887F`.
  - The soloed pill shows a persistent selected outline, not a pause glyph. Pressing the soloed pill again returns to the full mix.
- **A2 (G+O) · Dimmed pills.** Their rays stay at 35%. The pills themselves stay legible: 14 px label `#B8B3A9`, outline `#62605A`.
  - Show one pill in its hover state with a 12 px play glyph on the right in `#8D887F`, to make tap-to-solo discoverable.
  - Show one with a visible 2 px focus ring.
- **A3 (O) · Fewer text tiers.** Merge "First song free · no card required" into the description: "…from 60 instruments. Your first song is free, no card needed." Remove the separate line.
- **A4 (O) · Punctuation.** Single-line hints take no full stop, everywhere.
- **A5 (G) · 01b heading.** "Check your email" is 24 px semibold. Directly below it, at 14 px: "Sent to **maya@studio.fm** · Change email".
- **A6 (O+G) · 01b layout.**
  - No reserved hole. "Resend code in 0:42" sits 12 px under the cells, in a stable 32 px row. When the timer ends it becomes an underlined "Resend code" in the same position.
  - "Or tap the sign-in link in that email" moves to a footnote under the resend row.
- **A7 (B) · 01c selection.**
  - Fill the **whole cell** interior (`#3A3834`, inset 3 px, radius 6). No glyph-tight slugs.
  - The 2 px group ring is the only focus cue.
  - Error distinction: a 4 px `#FFFFFF14` halo outside the ring, a **filled disc** alert icon with a dark "!", and the message at 13/18 weight 500.
- **A8 (G) · 01c copy and spacing.**
  - Message: "That code didn't match. Try again." "2 attempts left" stays 12 px and right-aligned.
  - The status row sits 12 px below the ring. The resend row sits 16 px below the status row, on the same baseline position as 01b's resend.

## B · Picker `Knl2Y`, `a6IjAf` and paywall `mZP15`
- **B1 (B) · Cost said once.**
  - Remove the "Counts as 1 song" line under the CTA. The CTA keeps the cost.
  - Preset cards keep their usage line for comparison, at 12 px `#8D887F`. Drummer's "Counts as 2 songs" is the only emphasised one (12 semibold `#F4F2EC`).
- **B2 (B) · Other segment.** Label it "**Other · included**". One explanation, as a tooltip on the segment: "Other contains the rest of the mix." The meter caption holds only "Plenty left this month".
- **B3 (G) · Selected preset.** 2 px `#B9B5AC` outline plus the check. Other cards get a `#31312D` border. Stem strips stay coloured.
- **B4 (B) · 03b height.**
  - The tray is capped at viewport − 64 (≤ 836 in a 900 frame; aim for ≤ 780 to show breathing room).
  - The song header, the search field and the cost footer are **pinned**. Only the options list scrolls: show a subtle top/bottom fade, and show content continuing below the fold so the scroll is evident.
- **B5 (G) · Modified preset.** "Band · Custom" becomes one chip: "**Band · modified**".
- **B6 (G) · Action grammar.** Every action uses the same form, at 13 px with the cost in `#F4F2EC`:
  - "Split vocals · 7 stems · 2 songs"
  - "Split the kit · 10 stems · 2 songs"
  - "Use full guitar · 5 stems · 1 song"
  - inside Guitar options: "Use one acoustic track · 5 stems · 1 song"
- **B7 (O) · Bass label.** Bass gets its group label (13 px `#B9B4AA`), like the other groups.
- **B8 (G) · Paywall allowance.**
  - Directly under the two plan choices, at 13/18 `#B9B4AA`: "Hundreds of songs every month with either billing period. Your allowance refills monthly; unused songs don't roll over. Splits with 7–12 stems count as two songs."
  - Monthly's price is at full legibility.
  - The renewal line sits directly under the CTA at 13 px `#B9B4AA`.
  - Remove the old footnote.
- **B9 (B) · Pending song.**
  - Plain context, not a card: no border, no background. A 28 px cover, then at 13 px `#B9B4AA`: "Rehearsal take 3 · 5 stems will join the separation queue after checkout".
  - Place it 12 px above the CTA.
- **B10 (B) · Paywall stage.**
  - Show a played state: the Piano pill has the selected outline, and the header line reads "Soloing piano".
  - The play button shows pause, with a 2 px progress line along the cover's bottom edge.
  - End the column with a one-line mini transport "1:12 / 3:29", so the left column bottoms out level with the right column. No dead space.
- **B11 (O) · Copy.** "Solo a part to hear it alone"; "Stays in your library on Free".
- **B12 · Backdrops.** Rebuild them from the current `rrrrj` once the Library is done, and keep the paywall's free-user simplification.

## C · Mixer `nTdfb` and motion `nvVzN`
- **C1 (G) · Chord lane.**
  - At full zoom, each section's summary pill is aligned to its section span.
  - The **current chord block** sits at its real beat position, so the playhead crosses its boundary at the audible change. The next chord's onset tick is also at its real position.
- **C2 (B) · Loop vs playhead.**
  - Loop guides are 1 px **dashed**. The playhead is **solid**, with a 2 px `#151514` knockout halo wherever it crosses labels.
  - Hide any ruler numeral within 10 px of the playhead cap.
  - 12×16 grips inside 32×32 targets.
  - The boundary hint ("Loop end · after bar 54") sits **in the ruler row, right of the handle**. It's visible on hover/focus/drag, and must not cover the Sections lane.
- **C3 (O) · Transport flats.** Noto Music at 1.0×, raised 0.12em ("D♭", "→ A♭").
- **C4 (O+T1) · Rhythm guitar.** The rhythm guitar lane, dot and slider are `#FFD98A`.
- **C5 (G) · Transport tooltip.** The leading transport control (back/restart) has a tooltip naming its exact destination: "Back to loop start · bar 39".
- **C6 (B) · Motion board, event timing.** Variable waits get their own `E → E + N ms` axis, separate from the 0–750 ms UI axis. Card → mixer reads "250 ms · cover docks". The peaks reveal is on the E-axis. Apply the same treatment to checkout, retry and Spotify lookup.
- **C7 (G) · Checkout outcomes.**
  - Three frames: **canceled** ("Checkout canceled", selection kept), **failed**, and **confirmed** ("Nothing was charged" appears only on canceled/failed, after confirmation from the provider).
  - Say where focus lands on success for **both** origins, including Upgrade with no pending song.
- **C8 (O) · Card footer.** Every card has the Clock / Interruptible / Focus footer. "Unchanged" is a valid value.
- **C9 (O) · New card "First separation".** `success-check` (500 ms, 8 px blur, rotating from 80°), a chime timed to the path end, and where it plays.
- **C10 (O) · One cover card.** Merge "Stems land → cover colours" and "Cover families" into one card.
- **C11 (O) · Drift.** "Refills", "Open mixer →", shake 4 px. Label slugs "CLI name".
- **C12 (B) · Readable thumbnails.** Crop the Picker 03→03b, Card→mixer and Subscribe thumbnails to the area that changes, at 2×. Timeline labels are at least 12 px.
- **C13 (O) · Missing flows.** Add cards for: dismissing the paywall with a pending song (selection kept, focus back to Separate), deleting a song (it "goes somewhere": collapse plus an Undo toast), and exporting stems.
- **C14 (G) · Index.** A compact section index at the top of the board (Auth · Library · Picker · Mixer · Billing), with the event-notation legend repeated per section.

## D · Library `rrrrj` (+ stress `gzanF`) · done by the lead
- **D1 (G):** no fade over text, and 1:1 artwork.
- **D2 (O):** fixed 28 px footer row with aligned baselines.
- **D3 (O):** Retry and Choose stems use the same outline style; no cream fill.
- **D4 (G):** "Open mixer →" on hover **and** focus.
- **D5 (G):** queued status aligned with the active stage label.
- **D6 (O):** cancel tooltip above the × with an 8 px offset.
- **D7 (O):** no family repeat within 2 cards, and the record crop centred.
- **D8 (O):** tiles at 85% with grain and 6 px gaps.
- **D9 (O):** meter labelled "Used this month".
- **D10 (O):** cover inset hairline `rgba(255,255,255,.06)`, 8 px cover→strip gap, 4 px full-opacity strip.
- **D11 (G):** darker generated bands at ≥3:1 against the ground.
- **D12 (G):** hover/focus action on an opaque `#171716` backing.
- **D13 (O):** a published stem-palette board.
