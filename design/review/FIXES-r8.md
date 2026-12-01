# Round 8 → 9 fixes (merged from both reviewers)

Pen file: `/Users/sammitbadodekar/timbrel/design/timbrel-saas.pen`. It's already open in the Pen app, so edit it only through the `mcp__pencil__*` tools.

**Rules for working in Pen**
- Read the pencil skill docs first: `mcp__pencil__read_skill` with name `execute`. The full docs are at `/Applications/Pen.app/Contents/Resources/app.asar.unpacked/out/skills/pen-dev/`, which has `execute.md`, `pen-schema.md` and `generate.md`.
- Variables: `$bg $panel $card $card-hover $edge $edge-strong $text $text-2 $text-3 $ui $mono $display`. The stem colours are in `tokens` below.
- Functions defined in one `execute` call do **not** persist to the next. Plain data globals assigned without `const` do persist.
- Use `Get(id,{includePathGeometry:true})` if you need to read path geometry.
- After each change, export the frame to PNG with `Export([id],"png",dir,{scale:1})` and **look at it** with Read.
- Several agents are editing **different frames** of this file at the same time. **Touch only the frames listed for you.** Never delete or move anything else.

**Tokens**
- Colours: bg `#0B0B0A`; text `#F4F2EC`, text-2 `#A9A59C`, text-3 `#8D887F`.
- Stems: vocals `#FF5A36`, drums `#2F6BFF`, bass `#7B4DFF`, guitar `#F2A100`, guitar-2 `#FFC24D`, piano `#13A37B`, synth `#E0409A`, strings `#0AA2C0`, other `#8E9198`.
- Canonical stem order: vocals, drums, bass, guitar, guitar-2, piano, synth, strings, other.
- **Colour means sound:** hues are only ever stem identities, never status. Errors use shape, weight and motion, not red.
- Motion tokens: 250 ms in / 150 ms out, smooth-out.

When you're done, export your frames to `/Users/sammitbadodekar/timbrel/design/review/r9/` using the file names given below, check each one visually, then reply with a short list of what you changed and anything you couldn't do.

---

## A · Sign-in screens: frames `UWFDn` (01), `E4yFQ` (01b), `GJeuz` (01c)
The founder chose the equilateral Pink-Floyd prism hero, so keep it. Apply the hero fixes to the copies on all three frames so they stay identical.

1. **Ray exits.** Each stem ray must leave the prism's right face from its **own exit point**, at least 14 px apart, and run straight for its first ~40 px before it bends. Today the violet and magenta rays start on top of each other at about (1030,445) and cross. No ray may cross another.
2. **Prism depth.**
   - Stroke: 1.25 px at 70% white.
   - Fill: a top-to-bottom gradient from `#FFFFFF0F` to `#FFFFFF00`.
   - Inner fan rays: 0→10 px wide at 45% opacity.
   - A faint white bloom about 24 px across where the input beam hits the left face.
3. **Balance.** The art centre sits at y≈390 and the form at y≈490, leaving ~220 px empty at the bottom right. Move the art group down about 60 px, or align the centres.
4. **Preview legend.**
   - Group the "PREVIEW · NIGHT DRIVE (DEMO)" metadata and the MIX control into one 40 px preview header, with 12 px text and "Play full mix · 0:00 / 1:00".
   - Space the stem pills evenly (equal gaps, aligned to their rays) and remove the divider.
5. **Email CTA.**
   - The label is "Send sign-in code".
   - Add a 12 px helper line: "We'll also email a sign-in link."
   - The disabled label colour is `#8C8983`, which must be readable.
6. **01b, check email.**
   - Merge the helper into the sent-to line: "Sent to **maya@studio.fm** · Change email · or tap the link inside".
   - Entered digits stay `#DDD9D1`.
   - Add a reserved 20 px status line directly under the code group: spinner + "Checking code…".
   - Resend becomes plain 12 px `#A8A49D` text, "You can resend in 0:42" with tabular digits, in a slot of fixed size.
7. **01c, wrong code.** Make the error unmistakable without a hue:
   - All six digits appear selected, as if the field's text is selected and focused, with a 2 px `#EAE7DF` group focus outline.
   - The message "That code didn't match. Try again." is in full-strength text with a filled alert icon.
   - Add "2 tries left" in 12 px mono.
   - The resend countdown continues: "Send a new code in 0:31" as secondary text in the same slot (consistent with 01b).
   - Add a tiny annotation tag such as "shake 3 px · 80/60/60 ms" at 40% opacity beside the code group, so the static frame documents the motion.

Exports: `r9/01-sign-in.png`, `r9/01b-check-email.png`, `r9/01c-wrong-code.png`.

---

## B · Stem picker: frame `Knl2Y` (03), plus a new `03b`
Both reviewers say the picker should open with Customize **collapsed**.
- `Knl2Y` becomes the collapsed default (~420–480 px tall dialog). It shows:
  - the header,
  - the presets,
  - a single "Customize stems" row (a chevron and a one-line summary like "Vocals, Drums, Bass, Guitar, Piano · or pick from 60"),
  - the footer.
- Create `03b · Stem picker · customize` by copying `Knl2Y` to the right of the mixer, at around x 7700, y 0, without overlapping existing frames. Use FindEmptySpace. It shows the expanded editor with all the fixes below.

Fixes (apply to both where relevant):
1. **Header cover pill.** Make the cover 28 px, up from 20.
2. **Preset cards.** Give all five the same two-line structure: line 1 says what's included (e.g. "Vocals, drums, bass, guitar, keys"), line 2 is `N stems · N credits` in mono. Shrink the cards to ~108 px tall. Put the "BASE" badge **inline after the title** ("Band · BASE"), not over the waveform. Reduce or remove the mini waveforms; a thin row of stem-colour dots or a short segmented stem strip is better ("too much wave" was founder feedback).
3. **Cost doubling.** Show any option that pushes the price from 1 to 2 credits, such as "→ 7 stems · 2 credits", with "2 credits ↑" in full-strength text.
4. **Alignment.**
   - "Split vocals" and "Split the kit" use the same pattern; either both have a chevron or neither does.
   - All the "→ N stems · N credits" notes sit in one aligned column.
5. **Overlap.** Replace the dimmed Acoustic chip and the distant text with a 32 px button directly under Lead and Rhythm, "Replace both with acoustic", with "5 stems · 1 credit" beside it. Keep the guidance attached to it.
6. **Search.** Keep the "Search 60 instruments" field and remove the "Browse all 60" button.
7. **Footer.**
   - A 13 px summary above the meter: "6 selected · 1 credit".
   - A 12 px line: "7–12 selected stems cost 2 credits".
   - Clarify "6 selected stems + Other included free".
   - The CTA reads "Separate 6 stems · 1 credit".

Exports: `r9/03-stem-picker.png` (collapsed) and `r9/03b-stem-picker-customize.png`.

---

## C · Mixer: frame `nTdfb` (04), and the motion spec: frame `nvVzN` (05)

### Mixer
1. **Brand.** Add a 20 px **mono** brand mark (the split drum) beside the back button, with an 8 px gap. Copy it from the sidebar mark in frame `rrrrj` (find the frame named "Mark" under "Brand"), recolour it to `#EDEAE3` mono, and keep the 40 px song cover beside the title.
2. **Loop vs playhead.**
   - The playhead stays a continuous 1 px `#F3F0E9` line.
   - Draw the loop boundaries as dashed `#827F79` lines below the ruler, with small 10×14 handles.
   - Move the "LOOP · BARS 39 → 54" label off the ruler numbers (it hides 41 and 49). Make it a tag in the sections lane above Verse 2, or put it on its own sub-row.
   - Rename the zoom option "Fit loop" (was "Loop region") and the transport toggle "Loop Verse 2" (was "Repeat on · Verse 2").
3. **Chord lane.**
   - At full-song zoom, collapse each section's repeated progression into one pill per section, e.g. "D♭ A♭ B♭m G♭ ×4".
   - Mark the **current chord** at the playhead with a `#34322E` filled pill and 12 px `#F3F0E9` type, and give the next chord a lighter treatment.
4. **Muted vocals lane.**
   - Desaturate its slider fill and 4 px lane edge to ~35%, matching the dimmed waveform.
   - Raise the "MUTED" label to 12 px.
5. **Flat signs.** Flats must render properly, never as a fallback glyph box. Use a font that has U+266D, or draw the accidental as a separate smaller raised text at 0.8em with a 0.3em offset. Be consistent everywhere (key chip, chord lane, transport).
6. **Lane styles.** Bass and Other are drawn as filled envelopes, the rest as bars. Keep this, but make it a documented rule: sustained stems use envelopes, transient stems use bars. Add a tiny legend note in the lane header area, or leave it and say so in your reply.

### Motion spec board `nvVzN`
1. **Draw every timing bar on one shared ms axis** (e.g. 1 px = 1 ms) with 0 / 250 / 500 ticks.
2. **Card → mixer** must use the **real cover art**: the cover thumbnail flies into the 40 px mixer title thumb (shared element, 280 ms) while the 3 px stem strip under the cover stretches into the lane edges. Waveform placeholders reveal in parallel and crossfade to peaks (400 ms).
3. **Add the new Library flows:**
   - The mono dot cover becomes the colour cover when the stems land (each stem's dots take their hue, 40 ms stagger, 500 ms, once per song; this is the rare delight moment).
   - Drop-zone drag-over.
   - Spotify paste → validating → card appears.
   - Retry → the job returns to the in-progress strip.
   - The hover "Open mixer" action fades and rises 4 px over 150 ms.
4. **Separate → job strip.** The row and its status commit immediately on acknowledgement, with a 220 ms handoff concurrent with the row reveal. Also show the filtered/off-screen fallback (count updates plus a "View song" toast; no scroll jump).
5. **Add keyframes:**
   - Verify → wrong code → edit: shake 3 px with 80/60/60 ms segments, digits select, focus.
   - Loop end → loop start: the playhead snaps, never animates backwards.
   - For each, say whether it's clock-synced, interruptible, and where focus lands.
6. **Fix two frames that look like rendering bugs.**
   - "Stage changes": the overlapping "Separating / Refining drums" should be drawn at 50% with a blur hint.
   - "Split a stem": the Lead and Rhythm chips touch; add a 6 px gap.
7. **Add a "routine vs rare" row.**
   - Rare, expressive: first separation, cover colouring.
   - Routine, 150–250 ms: stage swaps, mute, filter, loop.

Exports: `r9/04-mixer.png`, `r9/05-motion-spec.png`.
