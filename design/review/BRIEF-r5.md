# Design council brief: Timbrel web app (round 5)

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

Look at the PNGs in `/Users/sammitbadodekar/timbrel/design/review/r5/` (1440×900 each). Open every image and look at it closely:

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

## Round 5 context

Scores so far (GPT-6.2 Sol / Opus 5.5):

| Round | GPT-6.2 Sol | Opus 5.5 |
|---|---|---|
| 1 | 7.5 | 7.0 |
| 2 | 7.9 | 7.8 |
| 3 | 8.2 | 8.2 |
| 4 | 8.5 | 8.5 |

The product owner explicitly asked for this hero: a Pink-Floyd-style prism, with the original waveform splitting into guitars, drums and so on. Keep the fan of waveform rays. Critique its execution, not its existence.

Changes since round 4:

- **Logo**
  - The prism is now a right-angle wedge with a vertical left edge.
  - The lanes start just off the slope with a knockout gap, have square ends, and are naturally staggered.
  - The app icons are optically centred at 62%. The 32 px favicon has no tile.
- **Sign-in**
  - The hero is shifted 36 px left, so the pills end with a 64 px right margin.
  - Rays are straight and never cross. Waveform bars run along each ray, growing as they disperse, then become horizontal lanes that end at 40 px pills.
  - The playing state: non-playing lanes sit at 60%, the input at 50%, and vocals at 100% with a 1.5 px playhead. The pill has filled pause bars and a vermilion progress fill behind its label.
  - The heading reads "PREVIEW A STEM · DEMO SONG".
  - The form heading is 20 px.
  - The email button reads "Send code and sign-in link" and shows its disabled state while the field is empty.
  - The legal links sit inline with no double gaps.
- **Check email**
  - The heading is 20 px, followed by "Sent to maya@studio.fm · Change" (Change is an inline link).
  - The code is six separate cells split 3+3, with only the active cell outlined.
  - "Expires in 10 min" is #A9A59C.
  - Status line: "You'll sign in automatically. The link in the email works too."
  - A single "Resend in 0:42" button. No inbox button is shown when the provider is unknown.
- **Library**
  - The strip is labelled "1 REFINING · 1 QUEUED" and shows both jobs: Yellow, and a queued row for Bohemian Rhapsody ("Waiting for a free GPU · starts automatically").
  - Bohemian Rhapsody is out of the grid. A ready "Dreams" card takes its place.
  - Ready cards have no buttons. Golden Hour shows the hover state: a brighter border, a play button on the cover, and "Open mixer →" in the meta row.
  - The drop tile has a visible "or browse files" 36 px button.
  - The failed card's meta reads "Refunded", next to "Retry · 1 credit".
  - The Clair de Lune cover shows 2 rows (piano + other).
  - The header reads "24 songs".
  - Meta text is 12 px, and the credits number is mono at 28 px.
- **Stem picker**
  - One split pattern throughout: a parent chip, a divider, then an action. A split parent becomes a mono "GUITAR ↳" label followed by standard chips and "Restore full guitar −1".
  - Vocals has a single "Split by [Role | Voice] +1 each" control.
  - Acoustic sits at 40% with 12 px "Included in lead + rhythm" text.
  - "Browse all 60" is a button next to the search field.
  - The footer reads "6 billable stems · Other included free".
- **Mixer**
  - A [Song | Loop] segmented zoom control is in the header, with Song active.
  - Every fader has its thumb left of the 0 dB tick, a 11 px dB value, and a MUTED tag where it applies.
  - Every chord change has a tick and a label: 40% for most, 70% for the next, a filled chip for the current. The ♭ is a vector glyph used everywhere, and JetBrains Mono is gone.
  - Waveforms fill about 85% of the lane height. Drums are drawn as transients and bass/other as filled envelopes.
  - The loop region has a 4% fill and 40% edges. Section guides are at 6%.

Score round 5 on its own merits. Hold the same 9/10 bar.
