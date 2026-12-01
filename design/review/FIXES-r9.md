# Round 9 → 10 fixes (merged from both reviewers; target 9.5 on every screen)

The common rules, tokens and Pen working rules are in `FIXES-r8.md` (top section). They all still apply: touch only your frames, export, and look at the result.

## Shared tokens (apply to every frame you own)

**Logo lockup.** Use one token everywhere:
- mark 22 px (the split-drum mark, 24-grid paths)
- 10 px gap
- "timbrel" in Inter Tight 20 / 600, tracking −0.02em (≈ −0.4)

In the mixer only, the mark is mono `#EDEAE3` at **50% opacity**, so it reads as a signature rather than a button.

**Key / flat token.** Write a flat as a separate text node, "♭" (U+266D), in font family **"Noto Music"** at 0.8× the surrounding size, raised about 0.3em. Place it between the root letter and the rest, e.g. `D` + `♭` + ` maj`. Use the same token everywhere a flat appears: Library card meta, picker, mixer key chip, chord lane and transport. Never use ASCII "Db", and never use a hand-drawn glyph.

**Hit areas.** Small icon buttons (cancel ×, loop handles) need a 32 px (or 24 px) hit area: an invisible frame around the icon.

---

## A · Sign-in screens: `UWFDn` (01), `E4yFQ` (01b), `GJeuz` (01c)

Shared hero fixes. Apply them to all three frames identically.
1. **Input beam.** Each waveform bar must stand **perpendicular to the beam's direction**, not vertical. Taper the amplitude from 0 at the tail to full height about 40 px before the prism face, so it reads as one beam entering the glass.
2. **"ORIGINAL MIX" label.** Today it's stranded at about (560,720). Put it 12 px under the start of the beam's tail, rotated to the beam angle, or drop it and caption the beam in the demo header.
3. **Demo header.**
   - One header aligned to the prism's left edge.
   - Left: "Night Drive · Interactive demo" in 12 px `#8D887F`.
   - Right: the full-mix control.
4. **Stem pills.**
   - Make them lighter: 32 px tall with a 1 px `#FFFFFF14` border.
   - Keep the colour dot and label; show the play glyph only on the active/hover pill.
   - Show **one active source**, e.g. Vocals, with a pause glyph and a 1 px warm-grey `#8D887F` outline. The others show their play glyph faintly or not at all; pick one rule and apply it consistently.
5. **Lockup.** Use the shared token.

**01 only:** under the email field, add the helper "We'll send a six-digit code and a sign-in link" at 12/16 `#AAA49C`, then 12 px before the submit button. Keep the legal line in its own row.

**01b · check email.** Show the state people **land on**.
- Six **empty** cells, with a 2 px focus indicator on cell 1.
- Above the group: "Type or paste the six-digit code".
- The sent-to line reads "Sent to **maya@studio.fm** · or tap the link inside", then "Change email" as the last item.
- Below the group: a reserved status row (empty in this state), then a reserved 32 px row with "Resend code in 0:42" at 12/16, tabular digits.

**01c · wrong code.**
1. **Remove** the "shake 3 px · 80/60/60 ms" annotation from the frame entirely.
2. **Selected code.**
   - Fill all six cells with `#2E2C28` and set the digits `#F4F2EC`, with **no** inner per-digit selection rectangles.
   - Drop the cell borders to `#FFFFFF0A`.
   - One 2 px `#EAE7DF` group focus ring.
3. **Status row.**
   - The filled alert icon, then "That code didn't match. Enter the latest code." at 13/18, full strength.
   - On the same row, "2 attempts left" in **sans** 12/16 `#A9A59C` (not mono).
4. **Resend row.** Same position and wording as 01b: "Resend code in 0:31".
5. **Digits.** Use the code `482917` (it matches the motion board).

Exports: `r10/01-sign-in.png`, `r10/01b-check-email.png`, `r10/01c-wrong-code.png`.

---

## B · Stem picker: `Knl2Y` (03) and `a6IjAf` (03b)

1. **Backdrop.** Rebuild it from the **current** `02 · Library` frame (`rrrrj`). Delete the old Sidebar and Main in both picker frames, then Copy `rrrrj`'s Sidebar and Main in at index 0 and 1. Keep the Scrim and Dialog on top. The picker was opened from the "Rehearsal take 3" card.
2. **Header cover.** At 28 px the mono dot cover reads as a grey smudge. Replace it with a simplified **4×4 dot glyph** (same seeded silhouette, about 3 px dots).

**03 footer**
- CTA: "Separate 5 stems · 1 credit".
- Under the meter, at 12/16: "Includes a free 'Other' track for remaining sounds".
- Threshold label over the second half of the meter: "7–12 stems · 2 credits".
- Remove the repeated "5 selected · 1 credit" and "5 selected stems + Other included free" lines.

**03b · customize**
1. **Two-column grid.** Chips on the left; a fixed 180 px right-aligned cost column on the right.
   - **No leader lines.**
   - Put a group label on every row: Vocals, Drums, Bass, Guitar, Keys. 13 px, with 12 px vertical gaps between groups.
2. **Cost column.** Show only the **delta** for an action, e.g. "+1 credit ↑" in full strength when it crosses into 2 credits, or "no change". The full current total lives only in the footer.
3. **Actions vs chips.**
   - Actions ("Split vocals", "Split the kit", "Restore full guitar", "Replace…") are **borderless ghost buttons** in `#A9A59C`, each with an icon.
   - Unselected chips keep their outline and colour dot.
   - "Add one more" becomes a 12 px caption: "Adding one more → 7 stems · 2 credits".
4. **Guitar.**
   - Rename the action "Replace lead + rhythm with acoustic", with "5 stems · 1 credit" right beside it.
   - Its note reads "Acoustic covers both parts".
   - Keep "Restore full guitar" in the same group.
   - Show "BETA" **once**, on the Guitar group label, not on each chip.
5. **Organ.** It must not reuse piano green. Give it a keys-family tint of piano, e.g. `#5CC9A0`, with a small sub-glyph or label "keys".
6. **Disclosure.** In expanded state, keep the same ≥36 px "Customize stems" disclosure control (chevron up) as in collapsed 03; don't shrink it to an 11 px label. Search filters the choices. Offer "Browse all 60" as a row inside a scrollable results area above the fixed footer.

Exports: `r10/03-stem-picker.png`, `r10/03b-stem-picker-customize.png`.

---

## C · Mixer `nTdfb` (04) and motion spec `nvVzN` (05)

### Mixer
1. **Playhead and labels.**
   - Where the playhead crosses label text (e.g. "Verse 2"), give it a 2 px `#0B0B0A` knockout.
   - Move the LOOP tag flush against the **right edge of the loop region**, 8 px inset, so it doesn't crowd the section pill.
2. **Loop.**
   - The transport toggle reads "Loop on · Verse 2" and is drawn **pressed**.
   - The label reads "Bars 39–54", and the right boundary lands on the start of bar 55.
   - The handles get 24 px hit areas.
   - Make the loop tint visible: `#FFFFFF08` over the lanes, plus a `#FFFFFF14` band on the ruler between the handles.
3. **Chords.**
   - Current chord: `#F3F0E9` 13/600 on `#3A3833` with a 1 px `#F3F0E9` ring at 30%.
   - Next chord: **plain** `#A9A59C` text, no box.
   - Add 1 px onset markers for the current and next chord at their real positions.
   - Give the "Chords" lane header a disclosure chevron (it expands to time-aligned blocks).
4. **Waveforms.** They must show song structure.
   - Scale amplitude by section: intro ~40%, verse ~70%, chorus 100%.
   - Drums are sparse 2 px transients with real gaps.
   - Piano is less dense than rhythm guitar.
5. **Flats.** Use the shared Noto Music token everywhere: key chip, chord lane, transport.
6. **Muted lane.**
   - The slider knob is also at 35%.
   - "Muted" is a separate 11 px label next to "Vocals", not in the gain readout.
   - The pressed **M** control stays full contrast.
7. **Brand mark.** 50% opacity (see the shared token).

### Motion spec board
1. **Ingest flow.**
   - File/link → **Preparing audio** → **Choose stems**. "Queued for separation" appears **only after Separate is acknowledged**.
   - Say where focus goes for an invalid link, a failed import and a rejected separation request.
2. **Honest timings.**
   - Cap user-driven routine motion at **250 ms**: shared element 250, FLIP 250.
   - Draw network-bound parts (peaks arriving, lookup) as **dashed "data arrives" bars**, or retag those cards "ROUTINE + data".
   - The stage-change lerp starts on the committed change and settles within 250 ms.
   - Anchor wrong-code at "verification rejected = 0 ms".
   - Loop wrap shows "last frame before wrap / first frame after wrap" with a **jump-cut mark** (two ticks, "0 ms"), with no arc.
3. **Cover colouring.**
   - The rule: the mono cover always pre-renders in the song's **seeded family geometry** (orbit, stripes or dots) in grey, so colouring is just a hue fill per stem.
   - Cap the total at 750 ms; stagger ≤ 22 ms when there are 12 stems.
   - The card's mono cover must match the Library's mono silhouette.
4. **Card → mixer.** The shared element runs 250 ms. Peaks arriving is a dashed data bar. Mixer controls are ready the moment the route commits.
5. **Add the missing cards.**
   - Picker 03 → 03b (`card-resize` 300 ms, chevron flip, footer pinned).
   - Library filter (sliding pill 250 ms + FLIP grid reflow 250 ms).
6. **Sync stale thumbnails.**
   - "Choose stems → picker" ends on the **preset cards** (collapsed 03).
   - Separate shows **5 stems**.
   - The wrong-code digits are `482917`.
   - "Job done → grid" uses the real **Yellow** cover flying from the strip into the grid, not abstract icons.

Exports: `r10/04-mixer.png`, `r10/05-motion-spec.png`.
