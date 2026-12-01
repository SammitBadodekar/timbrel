# Design council brief: Timbrel web app (round 2)

You are one of two independent senior product-design reviewers. You don't see the other reviewer's output. Your job is to score each screen honestly. **9/10 is the bar for shipping.** Don't inflate scores: a 9 means you would put it in a top-tier portfolio as-is, next to Linear, Family, Clerk or Raycast.

## Product

Timbrel is a paid web SaaS for AI music stem separation. You upload a song, pick the instruments you want (up to 12 of 60, for example vocals, drums, kick, snare, cymbals, lead and rhythm guitar, male and female voices), and a GPU job splits it into one track per instrument. Users then practise and mix in a multitrack player that shows tempo, key, chords and song sections.

Pricing is credit-based: 1 credit for 1–6 stems, 2 credits for 7–12. The first song is free. A failed job refunds its credits. Jobs move through these stages: upload, separate, refine (a second model splits drums, guitars or voices further), encode, analyse. A job waiting for a GPU is automatically moved to another free GPU.

Competitor: Moises. Audience: musicians who practise, cover artists, producers and DJs.

## Design direction (chosen; critique the execution, don't swap it for another)

- Dark "studio at night" UI.
- **Colour means sound.** The chrome is monochrome warm off-white on near-black. The only hues are stem identities (vocals vermilion, drums cobalt, bass violet, guitar amber, piano green, synth magenta), and a stem keeps its colour everywhere.
- Type: Inter Tight for UI, Instrument Serif italic for single expressive moments, Geist Mono for data (time, BPM, key, credits).
- Motif: waveform bars and dot-matrix textures.

## What to review

Look at the PNGs in `/Users/sammitbadodekar/timbrel/design/review/r2/` (1440×900 each). Open every image and look at it closely:

1. `01-sign-in.png`: sign in with Google or an email magic link.
2. `02-library.png`: the dashboard. It has a live "separating" card, a drop tile, a song grid with covers generated from each song's stems, and several states: ready, not separated, waiting for a GPU, and failed with a refund.
3. `03-stem-picker.png`: a dialog over the library with presets, fine-tune chips (parts that overlap are dimmed), BETA tags and a live credit cost.
4. `04-mixer.png`: the results and practice screen. It has a sections lane, a chords lane, stem lanes with S/M and volume, a muted lane, a loop region, a playhead, and a transport with speed, pitch, count-in and a meter.

There may also be `00-logo.png`, a logo exploration. If it is present, score each concept and recommend one.

## Required references (you must actually visit these and use them in your critique)

- https://benji.org/family-values: simplicity through gradual revelation, fluidity ("fly, don't teleport"), and delight through selective emphasis.
- https://transitions.dev/: motion recipes. Comment on the motion each screen implies, such as dialog in/out, tab pill, skeleton → content and stagger.
- https://vibrant.design/: a curated gallery of web app designs (look at Login and Signup, dashboards and interface shots).
- https://dribbble.com/: search for music and audio web apps, such as "stem separation", "audio editor web app" and "music dashboard". If the site blocks fetching, say so and use your own knowledge of the best shots.

Also read `/Users/sammitbadodekar/timbrel/design/review/DESIGN-PRINCIPLES.md`, the product's existing motion and visual principles.

## Output (exactly this structure, as your final answer)

For each screen (and the logo, if present):

```
### <screen>
Score: X/10
Strengths: 2–3 bullets
Blocking issues (what keeps it under 9): numbered, each with a concrete fix (exact element, what to change, values in px/colour/copy where possible)
Motion notes: what should animate and how (cite transitions.dev or family-values)
```

End with an **Overall** score and the **top 5 changes** ranked by impact. Be specific and blunt. Don't edit any files.

## Round 2 context

This is round 2. The round-1 reviews (both around 7/10) asked for the following, and the designer changed:
- **Colour rule:** status, progress, credits, loop region, meter, avatar and "first song free" no longer use stem colours. They use off-white at varying opacity. Failure is shown as a hatched cover plus a label, not in red.
- **Sign-in:** the hero is now a prism. This direction was **requested by the product owner and is not up for replacement**. The full-mix waveform enters as a white beam and leaves as six stem waveforms, each with a realistic envelope. The page also has an explicit "Sign in or create an account" line, the full-colour Google G, a labelled email field, a "Send sign-in link" button, a legal line, corrected copy ("up to 12 stems per song from 60 instruments") and a new check-email state (`01b`).
- **Logo:** D · Prism is now used in every screen's brand lockup.
- **Library:**
  - The job card is a compact single row: "Refining · 62%", step 3 of 5, and per-stem pills.
  - Every cover carries a status badge: Ready · N stems, Not separated + Choose stems, Queued + "moving to a free GPU", Failed · 1 credit refunded + Retry.
  - Filters show counts and include Failed.
  - Golden Hour now shows the same 7 stems as the mixer.
  - Both grid rows fit above the fold.
  - Credits are shown neutral and in mono.
- **Stem picker:**
  - Overlaps are explicit "Split" actions (Guitar is shown split into lead and rhythm, with "Undo split").
  - Unselected chips use neutral dots, and the blue banner is gone.
  - Every preset shows its cost, and the footer meter marks the price step at 7.
  - The CTA reads "Separate 6 stems · 1 credit", with "7 → 6 credits left" below and "Other included free".
  - "Browse all 60" is a real control.
- **Mixer:**
  - A bar ruler, neutral loop with handles and a "Bars 39–54" readout, and sections named Intro / Verse 1 / Chorus 1 / Verse 2 / Chorus 2 / Outro.
  - Chords are spaced by duration and shown as sounding chords at −2 semitones, and the key chip reads "D♭ maj · orig E♭".
  - The muted vocals lane keeps its vermilion identity at low opacity and its M button shows the "on" outline.
  - S/M buttons are 30 px, the Drums lane has a volume thumb with a dB readout, and a large current-chord readout sits in the transport.
  - The master meter is neutral.

Score round 2 on its own merits. Hold the same 9/10 bar.
