# Design council: round 9 (whole file, pass bar 9.5)

Read `/Users/sammitbadodekar/timbrel/design/review/BRIEF.md` first. It covers the product, the chosen direction, the required references (you must visit benji.org/family-values, transitions.dev, vibrant.design and dribbble.com), `DESIGN-PRINCIPLES.md` and the output format. Replace `{ROUND}` with `9`.

**The bar for this round is 9.5/10 per screen, not 9.** A 9.5 means you'd put it in a top-tier portfolio as it is, next to Linear, Family, Clerk or Raycast, and you have nothing left that you'd send back.

## What to review (`r9/`, 1440×900 each)
- `00-logo.png`: the council-approved "split drum" mark (L7, scored 9.5 by both reviewers). It is now used on every screen. Check only that it's applied consistently and the lockup sizes are right; don't re-litigate the mark.
- `01-sign-in.png`: the sign-in page with the prism hero. The founder chose the Pink-Floyd-style equilateral prism splitting a waveform into stem rays, so keep that concept.
- `01b-check-email.png` and `01c-wrong-code.png`: the email-code states.
- `02-library.png`: **redesigned this round** after founder feedback that there was "too much wave". It now has:
  - A distinct **"add a song" band**: a drop zone, plus "Or paste a Spotify link" with Import.
  - A compact **in-progress strip**: one refining job with stage progress and stem chips, and one queued job waiting for a GPU.
  - Song cards with **cover art**. Real artwork comes from Spotify imports or art embedded in the file. When there's no artwork, the app draws a **cover generated from the song's own stems**: the stem colours, in one of three pattern families (orbit, stripes or dot-matrix), chosen per song so no two look alike. A song that hasn't been separated gets a monochrome dot cover. A thin segmented strip under each cover shows the stems in their colours.
  - States shown: ready, ready with a hover ("Open mixer"), not separated ("Choose stems"), and failed with a refund ("Retry").
- `03-stem-picker.png`: the picker dialog, now over the new Library, with the song's cover in its header pill.
- `04-mixer.png`: the practice mixer, now with cover art in the title.
- `05-motion-spec.png`: the motion spec board.

## Also judge
- **Coherence across the whole file:** the logo, type, colour-means-sound and covers.
- **The generated covers:** are they beautiful and distinct, and do they work beside real photos?

## Output
Use the per-screen format from BRIEF.md (score, strengths, blocking issues with concrete fixes and values, motion notes), then an **Overall** score and the **top 5 changes** ranked by impact. For each screen, say explicitly whether it **passes 9.5**. Be blunt. Don't edit any files.

## Round 9 changes (judge the new frames on their own merits; round-8 notes are in FIXES-r8.md for context only)
- **Library:**
  - Covers and the stem strip now come from each song's real stems, in canonical order. Golden Hour matches its mixer.
  - Generated covers are seeded per song: thickness comes from stem energy, spacing from BPM, and angle and origin from the song, with grain and a vignette.
  - The add band is now two flat 64 px pieces: a dashed drop target, and a Spotify field with an outlined Import button.
  - The job strip reads "3 of 5 · …" with labelled stages, a queued row and cancel buttons.
  - Card actions sit in one footer slot. The only filled CTA is Choose stems.
- **Sign-in:**
  - Rays exit at separate points with no crossings, and the prism has more depth.
  - The art is rebalanced, and the preview header is unified.
  - The CTA reads "Send sign-in code". The 01b and 01c states are reworked.
  - The prism keeps spectral order (vocals, guitar, piano, drums, bass, synth) on purpose, for the prism look.
- **Picker:** `03-stem-picker.png` is now the collapsed default. `03b-stem-picker-customize.png` is the expanded editor.
- **Mixer:** adds a brand mark, dashed loop bounds, a collapsed chord lane with the current chord highlighted, a fully dimmed muted lane, drawn flats and a lane-style legend.
- **Motion spec:** now 1950 px tall, with a shared ms axis, real-cover card → mixer, the new Library flows, keyframes, and a routine-vs-rare panel.
