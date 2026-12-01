# Design council brief: Timbrel web app (round 7)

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

Look at the PNGs in `/Users/sammitbadodekar/timbrel/design/review/r7/` (1440×900 each). Open every image and look at it closely:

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

## Round 7 context

Scores so far (GPT-6.2 Sol / Opus 5.5):

| Round | GPT-6.2 Sol | Opus 5.5 |
|---|---|---|
| 1 | 7.5 | 7.0 |
| 2 | 7.9 | 7.8 |
| 3 | 8.2 | 8.2 |
| 4 | 8.5 | 8.5 |
| 5 | 8.6 | 8.5 |
| 6 | 8.7 | 8.6 |

**Fixed decision:** the product owner chose an equilateral, Pink-Floyd-style prism for the sign-in hero, with the waveform splitting into rays. The logo is a separate simplified wedge. Don't ask to merge their shapes.

Boards this round:
- 00 logo
- 01 sign-in
- 01b check email (verifying)
- 01c check email (wrong code)
- 02 library
- 03 stem picker
- 04 mixer
- 05 motion spec

Changes since round 6:

- **Sign-in**
  - "▶ MIX" (Original mix) is now the first pill in the preview column, with a divider above the six stems. A quiet "ORIGINAL MIX" label sits at the input.
  - Progress has one source of truth: a 2 px rail inside the playing pill at 40%, and the ray playhead at 40% of the straight lane.
  - The header reads "PREVIEW · NIGHT DRIVE (DEMO) · 0:24/1:00", right-aligned.
  - Every ray has a 4 px minimum bar height, so the drums show transients rather than dashes.
  - The input waveform bars are vertical (screen-aligned).
  - The form block is lowered so the column is better centred.
- **Check email**
  - Two states are shown: verifying (01b) and wrong code (01c).
  - "You can also use the sign-in link in the email." sits under the recipient.
  - "Expires" and the spam hint are removed while verifying.
  - Digits are at 70% while verifying.
  - Resend uses the disabled token (6% fill, no stroke) while counting, and becomes the active "Send a new code" after an error.
- **Library**
  - The repeated status subtitle is gone.
  - The job card leads with "Refining drums · about 40 s left". The queued job is a 40 px sub-row inside the same card ("Waiting for a GPU · starts automatically").
  - The failed card has a "!" badge, the reason in the artist line ("timed out"), and "1 credit refunded" next to "Retry · 1 credit".
  - The hover card keeps its full meta, adds "Open mixer →" beside the title, and shows a "▶ Preview" pill on the cover.
  - Each cover's loudest stem takes about half its height (guitar for Hotel California, synth for Blinding Lights, drums for Dreams, vocals for Golden Hour).
- **Stem picker**
  - Split actions are outlined 32 px buttons with the resulting total beside them: "Split vocals ▾ → 7 stems · 2 credits", "Split the kit → 10 stems · 2 credits", "Restore full guitar → 5 stems · 1 credit".
  - Band carries a "BASE" tag next to "Custom · based on Band".
  - The guitar family label is sentence case above the row, so every chip starts at the same x.
  - Acoustic shows "Overlaps with lead and rhythm guitar" and "Replace with acoustic".
  - Preset thumbnails have 3 rows at most (the hero stem large, the rest at 30%).
  - Unselected dots show their stem hue at 35%.
  - The search field has a visible stroke, and the CTA reads "Separate 6 stems · 1 credit".
- **Mixer**
  - The chord lane is drawn as alternating spans with every chord labelled: past chords in #6F6B64, the next in #A9A59C, the current in a filled chip.
  - ♭ is a superscript vector glyph.
  - Loop handles are brackets, distinct from the pointed playhead, and the readout reads "LOOP · BARS 39 → 54".
  - The header chips read "TEMPO · ORIG 94 / 80 bpm" and "METER 4/4".
  - Ruler numbers are 11 px #A9A59C, and "in 8 beats" is 12 px #A9A59C.
- **Motion spec**
  - The board is rebuilt with real-element start/mid/end storyboards for each moment, plus timeline bars showing the overlapping durations.
  - The rules are corrected: smooth-out for movement, bounce tokens for emphasis, time-based lerp for live values, and FLIP after layout resolves.
  - Card → mixer is 300 ms in parallel with the lane reveal.
  - Off-screen completion is specified, and Esc reverses from the current state.
  - An "Also specified" row adds refund → balance, first separation, picker cancel, job done in mixer, prism entrance and code accepted.
- **Logo**
  - The app icon is optically re-centred.
  - The small lockup keeps one input bar.
  - Case rule: the wordmark is lowercase "timbrel"; prose uses "Timbrel".

Score round 7 on its own merits. Hold the same 9/10 bar.
