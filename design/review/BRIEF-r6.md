# Design council brief: Timbrel web app (round 6)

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

Look at the PNGs in `/Users/sammitbadodekar/timbrel/design/review/r6/` (1440×900 each). Open every image and look at it closely:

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

## Round 6 context

Scores so far (GPT-6.2 Sol / Opus 5.5):

| Round | GPT-6.2 Sol | Opus 5.5 |
|---|---|---|
| 1 | 7.5 | 7.0 |
| 2 | 7.9 | 7.8 |
| 3 | 8.2 | 8.2 |
| 4 | 8.5 | 8.5 |
| 5 | 8.6 | 8.5 |

The prism hero with the fan of waveform rays is the product owner's explicit choice, so critique how it's executed, not whether it should exist.

This round adds a new board, **05-motion-spec.png**. It specifies the six key transitions (picker unfolding from its trigger, spinner flying to the job strip, stage changes, finished job flying into the grid, card expanding into the mixer, chip splitting) with timings and the principles behind them. Score the motion intent there. Every other board is a static frame.

Changes since round 5:

- **Mixer**
  - The zoom control is labelled "ZOOM: Full song | Loop region", and the transport reads "Repeat on · Verse 2" in an on state. The two names no longer clash.
  - All faders use one gain-to-position scale (0 dB tick; −1.5, −3.2, −6 and so on placed proportionally), and S/M buttons are 36 px.
  - Active Mute is a soft fill (18% with a 40% stroke), not solid.
  - The bass and Other envelopes are 55% fill with a 1.5 px edge stroke.
  - Drums have a groove (downbeat and backbeat accents, fills).
  - In the chord lane every change gets a tick. Labels appear on the current chord, the next chord (12 px, #A9A59C) and section entrances.
  - The loop readout uses an en dash, and the meter has a peak-hold tick.
- **Library**
  - Golden Hour's cover now shows its real loudest stems (vocals large, drums, bass, lead guitar).
  - The failed card's badge reads "FAILED", its meta reads "Refunded", and the hatch is lighter.
  - Keys always show the mode.
  - The queued row aligns with the refining card (icon in the 72 px column, titles aligned) and reads "Bohemian Rhapsody Queen · queued, starts automatically".
  - The hover play button is 40 px at the bottom-right of the cover.
  - Projects is removed from the nav.
- **Stem picker**
  - There are five presets. Band is marked as the base, and "Custom · based on Band" sits beside Customize.
  - Preset thumbnails are mini waveform rows.
  - Splits state their resulting cost: "Split vocals [By role] [By voice] +1 stem → 2 credits", "Split the kit +4 stems → 2 credits", and "Restore full guitar −1 stem".
  - Selected chips carry a ✓.
  - Acoustic is aligned, with its explanation in #A9A59C.
  - There is more bottom padding, and the overlay behind the dialog is darker.
- **Sign-in**
  - Ray-to-lane elbows are rounded, with bars following the curve.
  - The input waveform stops 7 px before the prism face and fades out.
  - A new "▶ ORIGINAL MIX" pill under the input lets you compare the mix against a stem.
  - The vocals pill has a proportional progress fill with a leading edge.
  - The disabled email button has no stroke (6% fill, 35% text), and the placeholder is #8D887F.
  - Terms and Privacy Policy have real underlines.
  - The prism fill rhymes with the logo (#EDEAE3 at 6%).
- **Check email** now shows the verifying state:
  - All six digits are filled, in a lighter fill than empty cells, as one paste-friendly field.
  - A 20 px status slot reads "Checking code…".
  - "Change email" is underlined.
  - "Resend in 0:42" sits in a fixed 140 px button.
- **Logo**
  - A light-tab favicon variant is added: a dark wedge on a light tab.

Score round 6 on its own merits. Hold the same 9/10 bar.
