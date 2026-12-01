# Design council: round 12 (whole file, pass bar 9.5)

Read `/Users/sammitbadodekar/timbrel/design/review/BRIEF.md` first. It covers the product, the chosen direction, the required references (you must visit benji.org/family-values, transitions.dev, vibrant.design and dribbble.com), `DESIGN-PRINCIPLES.md` and the output format. Replace `{ROUND}` with `12`.

**The bar for this round is 9.5/10 per screen, not 9.** A 9.5 means you'd put it in a top-tier portfolio as it is, next to Linear, Family, Clerk or Raycast, and you have nothing left that you'd send back.

## What to review (`r12/`, 1440×900 each)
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

## Round 11 context and changes
Judge the frames on their own merits. Last round's notes are in `FIXES-r10.md`, for context only.

**The pricing model changed (founder decision; critique the execution, not the model).**
- **Plan:** credit packs are gone. There is ONE plan, Yearly $24.99 (preselected and prioritised, "Save 58%") or Monthly $4.99.
- **Allowance:** both plans have the same month-to-month allowance. It resets monthly and unused songs don't roll over.
- **Free tier:** one song.
- **Copy:** pricing is roughly at cost, so the copy is deliberately vague ("hundreds of songs every month") and never shows exact counts. 7–12 stems count as 2 songs. Failed splits never count.

**What's new this round** (judge the frames on their own merits; last round's merged notes are in `FIXES-r11.md`)
- **New `02s-library-loud-covers.png`:** a stress test with three loud real-world-style covers in the grid. Judge whether the grid survives.
- **02 Library:**
  - Real filter counts. The add band and the strip rows are aligned, and the cancel button has a tooltip.
  - "6 stems + Other" labels, "Not charged" on failed, and "Refills Jan 1".
  - Brighter meta text.
  - Data-driven covers: a full-bleed record whose ring widths come from stem energy, and a song-map tile cover (rows = stems, columns = sections).
- **01 · 01b · 01c:**
  - The solo state is real: the other rays and pills are at 35%. Spectral ray order.
  - The demo header is one row, and the form is lifted.
  - 01c shows a selection fill per digit, with "2 attempts left" right-aligned.
- **03 · 03b:**
  - The cost sits on the CTA ("Separate 5 stems · 1 song") and the meter labels are complete.
  - "Other" sits outside the 1–6 count as a hatched segment.
  - 03b has group hairlines, the guitar options are folded behind a disclosure, and there's a cover glyph in the header.
- **04 Mixer:** brand mark removed (the cover carries identity), flats at 1.0×, loop grips with states, muted-lane labels kept legible, and lighter S/M buttons.
- **05 Motion:** now 3890 px tall.
  - Subscribe with both origins, plus the checkout-fail branch and the billing switch.
  - One prism timeline, and event markers for variable waits.
  - Cover families, and exact transitions.dev slugs.
- **06 Paywall:**
  - The pending song is carried through ("Rehearsal take 3 starts separating right after you subscribe").
  - A renewal disclosure sits under the CTA.
  - The left panel is a stage you can play, with stem solo toggles.
  - Both columns are top-aligned.
