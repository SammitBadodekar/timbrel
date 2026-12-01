# Round 11 → 12 fixes (merged; target 9.5 everywhere)

Rules: see `FIXES-r8.md` (top section), plus the shared tokens in `FIXES-r9.md` and `FIXES-r10.md`. Touch only your frames, export and look at the result. Exports go to `design/review/r12/`.

## File-wide rules (new, apply to every frame you own)
1. **Mono only for standalone data readouts** (timecode, BPM, key chips, meters, field values). Digits **inside sentences** use Inter Tight with tabular figures (e.g. "→ 10 stems · counts as 2 songs" is all Inter Tight).
2. **Flats below 14 px.** Noto Music "♭" at **1.0×**, raised about 0.12em. Never use a 0.6× superscript.
3. **"6 stems + Other".** Golden Hour has six named stems plus Other. Write "6 stems + Other" everywhere: Library card, mixer header, paywall.
4. **Allowance wording.** Always "counts as 1 song" / "counts as 2 songs" (never bare "counts as 2"). Main CTAs carry the cost: "Separate 5 stems · 1 song".
5. **One modal scrim token:** 65% black plus a 3 px background blur, for every dialog (picker and paywall).
6. **Faint text floor.** Secondary text is never below `#8D887F`.

## A · Sign-in (`UWFDn`, `E4yFQ`, `GJeuz`)
1. **Real solo state.** While "Soloing vocals", the five other rays **and** their pills sit at 35% opacity. Vocals keeps its ring and pause glyph.
2. **Demo header.**
   - Put title and controls on one 32 px row, aligned either to the beam start (x≈607) or right-aligned to the pill column. Pick one edge.
   - Title is 13/500 `#A9A59C`.
   - The pause control's accessible label is "Pause vocals". Note it in the layer name.
3. **01 auth block.** Move it up about 32 px by tightening the gap after the description and lifting the headline group a little. Keep the 48 px controls.
4. **Ray order.** Swap Bass and Synth so violet is the outermost ray and magenta sits next to it, completing the spectral order. Pills follow.
5. **01b.** "Or tap the sign-in link in that email." uses `#8D887F`, not darker.
6. **01c.**
   - Show the selected state inside all six cells: a `#FFFFFF1F` selection fill behind the digits, plus the outer focus ring.
   - Status row: "That code didn't match. Enter the latest code." at 13/18 on the left. "2 attempts left" at 12/16 `#B9B4AA` is **right-aligned** to the column edge, no middle dot.

## B · Picker (`Knl2Y`, `a6IjAf`) and paywall (`mZP15`)
Rebuild the picker and paywall backdrops from the **current** `rrrrj` Library once I hand over (copy Sidebar + Main). For the paywall, keep its free-user simplifications: two songs, Free plan card.

**Picker**
1. **CTA and cost.** CTA reads "Separate 5 stems · 1 song" (03) or "Separate 6 stems · 1 song" (03b). Directly under it, "Counts as 1 song" in 12/16 `#D8D4CC`, replacing "Plenty left this month". Put the allowance hint in the meter caption instead.
2. **Meter labels.** "1–6 stems · counts as 1 song" | "7–12 stems · counts as 2 songs". The 6th segment (Other) is drawn **hatched**, outside the 1–6 count, with a tiny "Other · free" label.
3. **Presets.** Every card gets a fixed final usage line. The Drummer card reads "Counts as 2 songs" in 12 px semibold (drop the ↑).
4. **Header pill cover.** At 28 px it's a smudge. Draw a simplified 28 px glyph instead: 5 columns of 3 px dots in `#D8D4CC`, keeping the same oval silhouette.
5. **03b.**
   - Bass gets its group label back, or a 12 px gap plus a `#30302D` hairline between groups.
   - Guitar uses **one** indent on the chip column. "Restore full guitar" stays visible beside the chips. Move "Replace lead + rhythm with acoustic → 5 stems · 1 song — covers both parts" into a **"Guitar options"** disclosure row, shown collapsed.
   - Move the trailing hints ("lead + backing", "kick, snare, toms…") into the split action's tooltip. Remove them from the row.

**Paywall `06`**
1. **Carry the pending song.** Above the CTA, a row with Rehearsal take 3's 28 px cover and "Rehearsal take 3 starts separating right after you subscribe." CTA: "Continue with yearly · $24.99".
2. **Copy.**
   - Eyebrow: "You've used your free song".
   - H2: "Keep hearing *every part.*"
   - Sub: "Subscribe to keep splitting. One plan, priced at about what the GPUs cost us."
3. **Renewal disclosure,** within 8 px under the CTA, 13/18 `#B9B4AA`: "$24.99 billed yearly. Renews until canceled; cancel anytime in Settings." Left-align all footnote text. Footnote: "Same allowance on both billing options. It refills each month and unused songs don't roll over. Bigger splits (7–12 stems) count as 2 songs."
4. **Left panel.**
   - It's a **stage**: a blurred copy of the cover at about 25% behind, under an 80% black overlay (ambient glow).
   - A 40 px play button on the cover, and a row of the 7 stem dots with names (Vocals, Drums, Bass, Lead gtr, Rhythm gtr, Piano, Other) as solo toggles.
   - Caption: "Golden Hour · JVKE" / "6 stems + Other · ready to practise" / "Yours to keep on Free".
5. **Alignment.** Top-align both columns to the same y.
6. **Wording.** "60 instruments", not "60 parts".
7. **Scrim.** Use the shared token (65% + 3 px blur).

## C · Mixer (`nTdfb`) and motion (`nvVzN`)
**Mixer**
1. **Header.** Replace the grey mark: either use the cream mono version `#ECE9E2` at 18 px, or remove it and keep a 16 px gap from back to cover. Prefer **removing** it; the cover is the identity here.
2. **Meta.** "6 stems + Other".
3. **Flats.** Use shared rule 2 in the chord lane, Key card and transport.
4. **Loop.**
   - Each handle is a visible 12×16 grip inside a 32×32 target, in one stronger neutral when active, with focus and drag states.
   - Tooltip reads "Loop end · after bar 54" (tag stays "Bars 39–54"), offset 8 px below the ruler so it doesn't cover "57".
5. **Muted lane.** The label "Vocals", the "Muted" tag and the gain readout stay at `#B9B4AA`+. Only the waveform (plus slider fill) dims to 35%. The pressed M stays full contrast.
6. **S/M buttons.** 28 px with a 6 px radius. The bright fill is only for the active state.

**Motion board**
1. **Subscribe card.**
   - Specify both origins: Separate in the picker, and Upgrade in the sidebar.
   - Add a **checkout pending → canceled/failed → retry** branch that preserves billing period, amount and the pending stem selection, and says where focus returns.
   - Add the **Yearly ↔ Monthly** switch: the radio ring slides; the CTA text-morphs "Continue with yearly · $24.99" ↔ "Continue with monthly · $4.99", sharing "Continue with ".
2. **Prism timing.** Plot entrance and rays on one timeline: input 0–400, rays start at 200 with a 40 ms stagger, last ray done by 600.
3. **Variable waits.** Link lookup, prepare audio and peaks arrive each get an **explicit event marker**, with the follow-on animation timed relative to it. Don't imply a fixed latency.
4. **Cover colouring** is retagged "Occasional" (not rare). Add thumbnails for the record and tile families and for Spotify art arriving (skeleton reveal). Add a prism-solo card: other rays dim to 35% over 150 ms.
5. **Thumbnails.** Crop the picker and filter thumbnails to the area that changes, or make that row 2× taller so they're legible.
6. **Recipe names.** Match transitions.dev slugs exactly: modal, card-resize, tabs-sliding, number-pop-in, success-check, text-morph, skeleton-reveal, error-state-shake, text-states-swap.
