# Landing L2: final checklist (CONVERGENCE)

This is the **last fix pass**. Every item has an ID. In the verification round, each reviewer checks only that their own IDs are done. G = GPT-6.2 Sol (scored 8.5), O = Opus 5.5 (scored 8.5), B = both. Where they disagreed, the resolution here is final.

Constraints are as before: `apps/web` only, use the stageshow skill and rehearse with `--gate`, no commit or deploy, re-run `tools/posters.mjs`. Re-shoot everything into `design/review/landing/v3/` using the same names.

## Hero
- **H1 (G):** subline is "Upload a song or paste a Spotify link. Split it into up to 12 tracks, then slow down and play along."
- **H2 (O):** fade the last 48 px of each lane to 0 with a mask. The label dot sits 12 px after the fade, so no ray ends on a hard vertical cut.
- **H3 (O):** scale the prism glass to about 280 px wide (+27%), keep the lane pitch, and raise the glass edge to 85% opacity.
- **H4 (G):** over the last ~120 px of each ray, use that stem's real envelope (vocal phrases with gaps, isolated drum transients, sustained bass), matching the Split scene.
- **H5 (B):** "No card required" sits 8–10 px directly under the primary CTA, left-aligned to it, with the secondary link beneath. This applies on desktop and mobile.
- **H6 (O, mobile):** the prism keeps its elbows. Rays bend into six short horizontal lanes (about 22 px pitch, about 120 px long) to the right of the glass, labelled. No starburst and no lollipop dots.

## Split demo
- **S1 (G):** opening beat: the filename and original waveform get 500–650 ms alone, then the picker appears above them. The order reads upload → choose → separate.
- **S2 (O):** no dead frame. The picker collapse (card-resize, 300 ms) and the FLIP fly-apart run **together**: the lanes start from the mix's current rect at t=0 with a 40 ms stagger, and fan out from the mix's centreline over about 400 ms.
- **S3 (B):** each stem gets its own seeded envelope:
  - vocals: 3–4 phrases with 25–35% silence between them
  - strings: long 2-bar swells, offset a bar from synth
  - piano: attack and decay on each chord
  - synth: a steady pad with one filter swell
  - drums: sparse transients
- **S4 (G):** the held result has **no** in-UI "Open mixer" as its brightest control. Show a neutral "Split complete" status and keep the cursor out of the held frame. Put a real "See the mixer →" link beside Replay that scrolls to Practice.
- **S5 (G):** "7 stems · counts as 2 songs" holds as one stable line before separation starts.
- **S6 (O):** delete the left-column key/value list (Vocals / Drums / Guitar), since the bento already covers it. The copy reads "1–6 stems count as one song from your month. 7–12 count as two."

## Practice demo
- **P1 (G):** 74 BPM is visible for at least 700 ms **before** the loop wraps. Start earlier or trigger the speed change sooner. Playhead and timecode run on one clock. At the wrap, briefly emphasise the loop's left edge (150 ms).
- **P2 (G):** the header reads "Showing 5 of 8 tracks" ("5 of 8 tracks" in compact). Track order and envelopes match the Split scene.
- **P3 (O):** the "Loop · Chorus" badge gets its own 16 px strip, or sits inside the Sections row at the loop's left edge. Bar numbers are never covered, on desktop or at 390.
- **P4 (O):** the playhead never strikes through text. Labels get a 2 px background-coloured knockout, or the line stops at the lane area with only its cap in the ruler. Applies at desktop and 390.
- **P5 (O):** copy fixes: "Tempo · orig 92" and "Next · F in 3 beats", each with single spaces.
- **P6 (B):** swap the whole tempo value at once (text-states-swap 150 ms) in a fixed-width cell, so no partial numerals show.

## Spotify link demo
- **L1 (B):**
  - Frame it at about 70% width, centred on the header and the import row.
  - At match time, collapse the background library into one muted "Recent songs" strip about 48 px tall, showing whole titles.
  - No cards are ever cut in half, from the poster through to the final frame, at 1440 and 390.
- **L2 (G):** the wide poster is the matched row with **Choose stems** as the single primary action, like the phone poster.
- **L3 (O):** after the click, "Choose stems" shows a pressed state (`bg-white/8`, 1 px ring at 18%, chevron rotated up 250 ms). The expanded state is labelled "Stems selected", with **Separate** emphasised. The cursor ends on Separate in its hover state, or fades out 150 ms after the click.
- **L4 (O):** move the ⌘V key HUD to 8 px under the URL field, or drop it. It must not float in a corner.
- **L5 (B):** the match holds for about 700 ms, then the picker grows from the row over 250–300 ms. At 390, nothing clips mid-move: card-resize the push and cap compact cards at about 88 px.

## Details / bento
- **D1 (G):** the section heading is "From the whole band down to one hi-hat". Cut the duplicate sentence from the lead card. Opus liked the old line; GPT's is the resolution.
- **D2 (O):** sub-stem waveforms must be distinct:
  - kick: transients on beats 1 and 3
  - snare: transients on 2 and 4
  - cymbals: dense 8th ticks at 40%
  - backing vocals: 60% amplitude, with gaps where the lead sings
- **D3 (B):** in the speed card, the progress strip sits 24–32 px under the copy. Add the pre-state "Waiting for a GPU…", which text-swaps to "Moved to GPU 2 · starting" (150 ms). Tighten the top-row cards.
- **D4 (B):** the failure card has no decorative Retry button and no second failure illustration. Use a compact "Timed out · Not counted" status beside the ledger on desktop and under the failed entry on mobile. Use a `1fr 1fr` grid with a 32 px gap, with no dead gutters.
- **D5 (O, 390):** "60" and "parts. Pick up to 12 per song." share one baseline (64 px numeral, 22 px title).

## Pricing
- **R1 (B):** the CTA carries the choice: `href = ${APP_URL}/checkout?plan=yearly|monthly`, following the checked radio. The label is "Start yearly · $24.99" / "Start monthly · $4.99", and it text-morphs, keeping "Start " still with no display:none swap. Reserve width so it doesn't jump.
- **R2 (G):** immediately below the selector, at 14–15 px: "Hundreds of songs each month with either billing period. Your allowance refills monthly; unused songs don't roll over. Splits with 7–12 stems count as two songs."
- **R3 (B):** the free song is mentioned only once inside pricing, as one "Try one song free · no card required" link right after the paid CTA. Delete the duplicates.
- **R4 (G):** on mobile, the order is selector → allowance note → paid CTA → free link → features.
- **R5 (O):** rename the "Timbrel" plan header to "Timbrel Pro", or drop it and start with the radios. Quiet the Save pill: a 1 px ring at 18% on a 6% white surface, with "58%" in mono. Sub-line: "Choose yearly or monthly billing". The GPU-cost pitch moves out of the card; one short line above the section is fine.

## FAQ, closer and footer
- **F1 (G):** open "Which files can I upload?" by default, showing the formats and the 10-minute limit. Drop the standalone failed-split row, but keep the cancellation-timing answer.
- **F2 (G):** heading is "Before you split a song."
- **F3 (O):** in the sticky left column under the heading, add a text-2 line: "Something else? Email us", linked to `SUPPORT_EMAIL`.
- **F4 (O):** the closing lane strip goes to 55–60% opacity with a radial mask, or reprises the prism exit converging into the CTA, so it isn't muddy.
- **F5 (O):** one icon for the FAQ plus/×: the same 1.5 px stroke, rotating 45° with a colour change only (250 open / 150 close).
- **F6 (G):** closer bottom padding goes from 112 to 72 px.

## Mobile
- **M1 (G):** cut page height to about 6,400 px. Pair section padding at 56–64 px, remove the duplicate failure card, and shorten the Import stage. Keep all 8 Split lanes visible.
- **M2 (B):** demo controls use one ghost-pill pattern, placed at the **top** of each preview in a 44 px strip, with distinct labels: "Play split demo", "Play practice demo", "Play link demo", then "Replay" after playing. On a tap, highlight the spot locally for about 150 ms.
- **M3:** apply P3, P4, L1 and L5 at 390 as well.
