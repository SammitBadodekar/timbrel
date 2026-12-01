# Design council brief: Timbrel web app (round 4)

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

Look at the PNGs in `/Users/sammitbadodekar/timbrel/design/review/r4/` (1440×900 each). Open every image and look at it closely:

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

## Round 4 context

This is round 4. Scores so far: round 1 7.5/7.0, round 2 7.9/7.8, round 3 8.2/8.2 (GPT-6.2 Sol / Opus 5.5). Changes since round 3:

- **Logo:** the board now shows only E (prism lanes).
  - Lanes are staggered at 100/84/68% lengths so the mark doesn't read as a sail.
  - Below 24 px it uses a 2-lane version with no input bars.
  - Square app icons are shown at 180, 64 and 32 px.
  - Every lockup uses the 2-lane mark at 20 px tall.
- **Sign-in hero:** the prism is still the hero (the product owner chose it), but it now uses the logo's language.
  - The prism is filled glass at 7% with a 1.5 px edge.
  - Each ray starts at the prism face with no random leaders, fans out, then straightens into one of six parallel stem lanes. Each lane ends in a 40 px play pill.
  - The pills sit under a "PREVIEW A STEM" heading.
  - Vocals is shown playing: a pause icon and a progress bar inside the pill.
  - Envelopes are recognisable: vocals in phrases, drums as transient grid hits, bass as smooth swells.
- **Sign-in form:**
  - "First song free · no card required" now sits under the form heading at 13 px.
  - The enabled email button has a #6B6861 border and #F2EFE8 text.
  - The original fan version is kept only as an alternative and is not part of this review.
- **Check email:** the form block is pinned so the headline doesn't move between states.
  - Heading "Check your email" at 22 px, then "Sent to maya@studio.fm".
  - The code is the primary path: an "Enter the 6-digit code" label, "Expires in 10 min", and one input styled as 6 cells.
  - A status line reads "You'll sign in automatically. Or click the link in the email."
  - Actions are 40 px: Change email, Resend with a mono timer, and a generic "Open inbox" (no Gmail guess).
  - The spam hint is at 13 px in #A9A59C.
- **Library:**
  - Every card has the same body (title, artist with stem count, then a 28 px meta row with an inline action), so nothing clips.
  - Ready cards drop the READY pill and get an "Open →" action.
  - Exception cards keep their badges, with inline actions: Choose stems, Retry · 1 credit, or none while queued.
  - The not-separated waveform is at 35%.
  - An "IN PROGRESS · 2" label sits above the job strip, which reads "REFINING" (with no stray %).
  - The queued card reads "Waiting for a free GPU" with no estimate.
  - The credits card shows "7 credits · 1–2 per song" without the 20-cell bar.
- **Stem picker:**
  - The Custom thumbnail now shows the actual selection as equal rows, labelled "Band + split". Duet has its own call-and-response thumbnail.
  - Rows follow mixer order: Vocals, Drums, Bass, Guitar, Keys.
  - The split controls are quiet text buttons that show their effect ("Split: lead + backing +1", "Split: kick, snare, toms, hi-hat, cymbals +4 · 2 credits"), separated from the stem by a divider.
  - The guitar group has borderless inner chips, neutral 10 px BETA tags and an explicit "Unsplit". Acoustic is shown at 35% with "inside Lead/Rhythm".
  - Cost is stated once: tier labels "1 credit" and "2 credits" sit over the meter halves, "6 selected + Other included" under the meter, the button reads "Separate [1 credit]", and "6 credits left after" sits below it.
- **Mixer:**
  - Waveforms follow the section map: quiet intro drums, no intro vocals or bass, lead guitar only in the choruses, a lift on the choruses, and an outro fade. 1 px section guides run through every lane.
  - There is no played/unplayed dimming. Only mute dims, and the muted lane shows a "MUTED" tag.
  - In the chords lane, only section-start, current and next chords are labelled, in JetBrains Mono, which renders ♭ properly.
  - Bar labels that collided with the playhead and the loop readout are hidden, and the readout uses an en dash.
  - "Fit song" and "Zoom to loop" sit on the ruler.
  - Faders have 0 dB ticks, and the steppers are 28 px.
  - "Song time · bar 41 · beat 1" appears under the clock.

Score round 4 on its own merits. Hold the same 9/10 bar.
