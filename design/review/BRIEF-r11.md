# Design council: round 11 (whole file, pass bar 9.5)

Read `/Users/sammitbadodekar/timbrel/design/review/BRIEF.md` first. It covers the product, the chosen direction, the required references (you must visit benji.org/family-values, transitions.dev, vibrant.design and dribbble.com), `DESIGN-PRINCIPLES.md` and the output format. Replace `{ROUND}` with `11`.

**The bar for this round is 9.5/10 per screen, not 9.** A 9.5 means you'd put it in a top-tier portfolio as it is, next to Linear, Family, Clerk or Raycast, and you have nothing left that you'd send back.

## What to review (`r11/`, 1440×900 each)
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

**What's new or changed:**
- **New `06-paywall.png`:** the paywall a free user sees after their one song. The left side shows the song they already split; the right side shows the plan.
- **02 Library:**
  - The sidebar has a plan/usage card instead of credits.
  - Hover is now an "Open" pill on the cover, and the metadata stays visible.
  - The Spotify field is a real input.
  - Mono is used for numbers only.
  - The covers are more varied: an orbit, a centred record, stripes, a column-coloured dot field and a tile family.
- **03 and 03b Picker:**
  - The wording is "counts as 1 song" / "2 songs".
  - The price sits next to each action, and the presets collapse to pills in customize mode.
  - The real cover is in the header, and the scrim is lighter.
- **01, 01b and 01c:**
  - The rays rebuilt: energy is continuous at the exit face, with arc-length bar spacing.
  - Sentence-case pills, the "Soloing vocals" header and the form spacing.
- **04 Mixer:** "A♭ in 6 beats" from one beat grid, per-section chord summaries, an RMS bass envelope, and a loop handle tooltip.
- **05 Motion board:** rebuilt thumbnails from the real frames, honest timings, and a new Subscribe card.

**Palette note:** strings (`#0AA2C0`, teal) is a named stem, as is organ (a hollow ring in the piano family).

**Keep in mind:** the founder explicitly asked for a distinct "add a song" section in the Library, so don't propose folding it into the header.
