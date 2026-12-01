# Design council: round 10 (whole file, pass bar 9.5)

Read `/Users/sammitbadodekar/timbrel/design/review/BRIEF.md` first. It covers the product, the chosen direction, the required references (you must visit benji.org/family-values, transitions.dev, vibrant.design and dribbble.com), `DESIGN-PRINCIPLES.md` and the output format. Replace `{ROUND}` with `10`.

**The bar for this round is 9.5/10 per screen, not 9.** A 9.5 means you'd put it in a top-tier portfolio as it is, next to Linear, Family, Clerk or Raycast, and you have nothing left that you'd send back.

## What to review (`r10/`, 1440×900 each)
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

## Round 10 changes
Judge the frames on their own merits. Round 9's notes are merged in `FIXES-r9.md`, for context only.

- **Shared:**
  - One logo lockup token everywhere: 22 px mark, 10 px gap, Inter Tight 20/600.
  - The mixer uses a 50% mono mark.
  - Flats are a single Noto Music "♭" token everywhere: Library cards, mixer key, chords and transport.
- **01 sign-in:**
  - The beam's bars run perpendicular to the beam, and the tapered input enters the glass.
  - One demo header: "Night Drive · Interactive demo" with "Play full mix".
  - The stem pills are lighter, with one active source (Vocals).
  - The helper line sits under the email field.
- **01b:** now the landing state, with empty cells and focus on cell 1. It shows "Resend code in 0:42".
- **01c:** the annotation is removed, and the selected code has one focus ring. The message reads "Enter the latest code", with "2 attempts left" and "Resend code in 0:31".
- **02 Library:**
  - The generated covers are one material: muted stem hues, grain, a soft light and a vignette. The stripes run at 15–75° with at least 30% dark space, and the mono silhouette is centred.
  - Every ready card shows key, BPM and time. Hover adds "Open ↗".
  - The failed card reads "Retry · 1 credit", and the refund is in the subtitle.
  - The add band is 56 px, and the Spotify field is a single container.
  - The job strip has legible stages, a queued row with a thumbnail and "Waiting for a GPU", and 32 px cancel hit areas.
- **03 and 03b picker:**
  - The backdrop is the current Library. The header has a 4×4 dot glyph.
  - The footer is simplified. 03b uses a grid with a fixed column showing only the credit change, plus ghost action buttons.
  - Guitar uses "Replace lead + rhythm with acoustic", with BETA shown once. Organ has its own tint.
- **04 mixer:**
  - Playhead knockouts and the loop tag sit at the loop's right edge, and the tint is visible.
  - "Loop on · Verse 2" is drawn pressed.
  - The current chord is emphasised and the next chord is plain, both with onset markers.
  - Waveforms follow the song structure, and the muted lane is fully dimmed.
- **05 motion:**
  - Ingest goes Preparing audio → Choose stems, and the job is queued only after Separate.
  - Routine motion is capped at 250 ms, and data waits are dashed.
  - Cover colouring follows its rule and caps at 750 ms.
  - New cards for picker resize and Library filter. The thumbnails are synced.
