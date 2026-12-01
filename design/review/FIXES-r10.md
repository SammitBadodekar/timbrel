# Round 10 → 11 fixes (merged from both reviewers; target 9.5 everywhere)

The working rules are in `FIXES-r8.md` (top section). The shared tokens are in `FIXES-r9.md`. Both still apply: touch only your frames, export, and look at what you exported. Exports go to `design/review/r11/` with the same file names as before.

## New shared rules for every frame
1. **Mono is for numbers only.** Geist Mono is allowed only for digits, units, key, time, BPM and credit counts. All labels, prose, stem names, badges, section labels and stage names use **Inter Tight in sentence case**: 12–13 px, `#8D887F` for secondary text and `#A9A59C` for status text. Some examples:
   - "START FROM" becomes "Start from" (12/500)
   - "VOCALS" becomes "Vocals"
   - "NOT SEPARATED" becomes "Not separated" (11/500)
   - In "Separated 2 h ago · 7 stems", the words go to Inter and the digits stay mono.
2. **Flats below 14 px.** Use "♭" (Noto Music) at **1.0×** the surrounding size, raised about 0.12em, with −0.04em tracking. Chord-lane text is 12/500. Above 14 px, keep the existing 0.8× and 0.3em raise.
3. **Stem palette.** Strings is a named stem: `#0AA2C0` (teal). The palette is vocals, drums, bass, guitar, guitar-2, piano, synth, strings and other. Organ is a piano-family stem, marked by a **hollow 8 px ring** in piano-family colour `#5CC9A0` instead of a filled dot. Use the same mark everywhere.
4. Use the en dash in ranges: "1–2", "7–12".

---

## A · Sign-in: `UWFDn`, `E4yFQ`, `GJeuz` (apply hero changes identically to all three)
1. **Rays at the exit face.**
   - Energy must be continuous. Each output path starts with bars as thick as its band at the face (8–10 px), dips to about 4 px over the first 40 px, then grows to full amplitude.
   - The bands inside the glass are at most 60% opacity.
2. **Bar spacing.**
   - Space bars by **arc length** (a constant 3 px pitch along the path), not by x.
   - On segments steeper than 35°, clamp bar length to 50% so the bars never stack into a hatched block. This matters on Synth and Bass.
   - Drum transients start only on the flat run.
3. **Stem pills.** Use sentence case, Inter Tight 13/500 `#D8D4CC`, and keep the dot.
4. **"ORIGINAL MIX".** Delete it, since the demo header already explains the beam.
5. **Demo header.**
   - When the demo is playing a solo, show "Soloing vocals" in 13 px beside the elapsed time.
   - The header button reads "Switch to full mix" during solo, and "Play full mix" when stopped.
6. **01 form rhythm.**
   - The helper "We'll send a six-digit code and a sign-in link" is 13/18, with 8 px above it (from the field) and 16 px below it (to the button).
   - The legal line sits 12 px under the button.
7. **01b.**
   - Sent-to, line 1: "Sent to **maya@studio.fm** · Change email".
   - Sent-to, line 2: 12/16 `#8D887F`, "Or tap the sign-in link in that email."
   - A reserved 20 px feedback line sits 8 px below the cells, and the timer "Resend code in 0:42" sits 8 px below that, at 13/18.
8. **01c.**
   - The status row sits **12 px** below the group ring.
   - Message: "That code didn't match." followed by "Enter the latest code from your email." in 13/18 off-white, with "2 attempts left" at 12/16 `#A9A59C` on the same row. It's fine to shorten to "That code didn't match — enter the latest code from your email." if it doesn't fit.
   - The resend row sits on the same baseline as 01b's.

## B · Picker: `Knl2Y` (03) and `a6IjAf` (03b)
Rebuild the backdrop again from the current `rrrrj` Library, since the Library changes this round. Then:
1. **Scrim.** 65% black with a 3 px background blur, so the invoking card ("Rehearsal take 3") stays recognisable.
2. **Header pill.**
   - The song title is Inter Tight 13/500 `#D8D4CC`; only "4:12" is mono.
   - Use the actual mono song cover, a scaled copy of the Library's Rehearsal take 3 cover art, at 28 px.
3. **Section labels.** "Start from" is Inter 12/500 `#8D887F`, and the other section labels match.
4. **Meter labels.** Label both halves at 12/16: "1–6 stems · 1 credit" over segments 1–6 and "7–12 stems · 2 credits" over segments 7–12. Put the divider exactly between segments 6 and 7. The CTA stays "Separate 5 stems · 1 credit".

**03b only**

5. **Fit.**
   - Cap the dialog at viewport − 96 px (≤ 804 px in a 900 px frame).
   - Pin the header and footer, and let only the chip area scroll; show a subtle scroll fade or thumb if content is cut.
   - In customize mode, collapse the presets into a **36 px pill row**: "Band · Guitarist · Vocalist · Drummer · Duet", with Band selected and tagged "Custom".
6. **Price next to the action.** Remove the far-right credit column. Put the **resulting total** within 16 px of each action, in 12 px:
   - "Split vocals → 7 stems · **2 credits ↑**"
   - "Split the kit → 10 stems · **2 credits ↑**"
   - "Replace lead + rhythm with acoustic → 5 stems · 1 credit"
   - "Restore full guitar → 5 stems · 1 credit"

   Anything that crosses into 2 credits shows "2 credits ↑" in full strength.
7. **Labels.**
   - Remove the stutter: rename the chips "Full vocals" and "Full kit".
   - For one-chip groups (Bass), drop the group label and let the chip carry the name.
   - Delete the "Adding one more…" caption; a tooltip covers it.
8. **Organ** uses the ring mark (see shared rule 3).

## C · Mixer `nTdfb` and motion `nvVzN`

### Mixer
1. **Beat-map consistency.** The playhead is at bar 41 beat 3, the D♭ chord spans bars 41–42, and A♭ starts at bar 43 beat 1. The transport must say "→ A♭ in **6 beats**". Every chord position, countdown and loop boundary must come from the same beat grid.
2. **Chord lane at "Full song" zoom.**
   - Show a per-section summary pill (e.g. "G♭ D♭ A♭ B♭m ×2").
   - Highlight only the current chord (D♭) inside the Verse 2 summary.
   - **No onset markers** at this zoom.
   - Chord text is 12/500, with flats per shared rule 2.
3. **Loop handles.** 32×32 hit areas. Show the hover tooltip state on the end handle: "Loop end · bar 55". The tag stays "Bars 39–54". The loop tint over the lanes is `#FFFFFF0D`.
4. **Bass lane.** Replace the smooth sine blob with an **RMS envelope at 1/16-note resolution**: 70% fill plus a 1 px 100% outline, with visible dips at the section boundaries (bars 9, 25, 41, 57).
5. **Lane-style legend.** Move "transient / sustained" out of the BARS header into a small "?" tooltip icon on the lanes header.
6. **Title meta.** "Separated 2 h ago · 7 stems" is Inter Tight 12 `#8D887F`, with tabular digits.
7. **Header spacing.** The gap after the back button is **16 px**, so the mark groups with the title.

### Motion board
1. **Rebuild stale thumbnails as scaled copies of the real frames.**
   - Hover: the cover keeps "E♭ maj · 94 bpm · 3:29", and "Open ↗" is a 28 px pill on the cover at its bottom-right.
   - Dot cover colouring: by **column**, matching the strip.
   - Split a stem: Lead is amber and Rhythm is light amber.
   - Wrong code: the 3+3 dash, with the 01c copy.
   - "Picker 03 → 03b" and "Library filter": use real content, not grey wireframes.
2. **Separate → job strip.** Hold "**Queued**" until a real stage event; it does not change to "Separating" at 220 ms.
3. **File/link → Choose stems.** The song shows "**Not separated**", never "Ready".
4. **Split a stem.** 210 ms per chip with a 40 ms stagger, both landing within 250 ms.
5. **Cover transition.**
   - A dot result colours its dots in place (by column).
   - Stripe or orbit results crossfade from the mono dot cover into the final seeded geometry, within the same 750 ms budget.
   - A single stem has zero stagger.
6. **Focus at the 0 ms marker** (dialog open, wrong-code select-all). The shake and disclosure animations run independently of keyboard readiness.
7. **Mute/solo** stay at 150 ms with no bounce. Note "supersedes DESIGN-PRINCIPLES §6 toggle".
8. **Add a "Credits purchase" card.** Use `number-pop-in` on the new balance and a counter that rolls up over ≤ 1400 ms. It's the "most polish" moment per family-values.
