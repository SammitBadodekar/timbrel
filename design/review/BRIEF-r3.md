# Design council brief: Timbrel web app (round 3)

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

Look at the PNGs in `/Users/sammitbadodekar/timbrel/design/review/r3/` (1440×900 each). Open every image and look at it closely:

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

## Round 3 context

This is round 3. Scores so far:
- Round 1: GPT-6.2 Sol 7.5, Opus 5.5 7.0.
- Round 2: GPT-6.2 Sol 7.9, Opus 5.5 7.8.

The product owner chose the prism hero on sign-in, and it stays. Changes since round 2:

- **Logo:** D (the outlined prism) is retired because it was too close to the *Dark Side of the Moon* cover. The new mark, E, has three waveform bars going in, a filled off-white prism, and three parallel horizontal "stem lanes" coming out in vermilion, cobalt and amber. A two-lane version is used at 16–24 px. E is now in every lockup.
- **Sign-in:**
  - The rays are in spectral order: vocals, guitar, piano, drums (cobalt), bass (violet), synth.
  - The stem labels are play buttons (▶ + colour mark + 12 px off-white mono). Each one plays a 6-second soloed demo; nothing autoplays.
  - The caption under the prism is removed.
  - "Sign in or create an account" is now a 16 px semibold form heading, and the divider reads "or use email".
  - "Send sign-in link" uses the active-state style.
  - The Terms and Privacy Policy links are underlined at higher contrast.
  - The left column is vertically centred.
- **Check email:**
  - The address sits on its own line.
  - Copy: "link and 6-digit code, both expire in 10 minutes".
  - There's an "Open Gmail ↗" primary button and a 6-box code entry.
  - "Change email" and "Resend in 0:42" are 36 px buttons.
  - There's a spam hint, and the leftover legal line is removed.
- **Library:**
  - Each cover is drawn from the song's own per-stem envelopes: at most 4 rows, heights set by energy, with intros, drop-outs and solos visible. The rest of the stems are merged into a grey row.
  - The stem dots are removed from the meta rows.
  - On the job card, Refine is partly filled with a shimmer, and stems show ✓ when done or a spinner while active. The line reads "step 3 of 5 · about 40 s left".
  - The queued card shows a grey source waveform with a shimmer and "Waiting for a free GPU · about 30 s".
  - The failed card gives a reason ("Timed out while refining") and a "Retry · 1 credit" button.
  - "Choose stems" is a secondary button, so "Add song" is the only solid primary.
  - The credits card says "1–2 per song".
  - Mono text is at least 11 px.
- **Stem picker:**
  - There's a sixth preset, "Custom", selected and marked "From Band". Band is back to "5 stems / 1 credit".
  - The preset thumbnails emphasise each preset's main stems, and "credit" is spelled out everywhere.
  - The label column is gone.
  - The splits are outlined buttons: "Lead + backing", "Male + female" and "Split the kit".
  - The guitar split is one grouped pill ("Guitar ⟨Lead guitar BETA · Rhythm guitar BETA⟩ ✕").
  - "Browse all 60" is merged into the search field.
  - The footer reads "6 of 12 · Other is free" and "1–6 stems = 1 credit · 7–12 = 2", with "+1 stem → 2 credits" under the CTA.
- **Mixer:** everything runs off one beat map, so the numbers agree with each other:
  - Bar ruler: 82 bars.
  - Sections: Intro 1–8, Verse 1 9–24, Chorus 1 25–38, Verse 2 39–54, Chorus 2 55–70, Outro 71–82.
  - Chords: two bars each.
  - Loop: bars 39–54, with handles on the ruler and the readout centred.
  - Playhead: bar 41 beat 1, matching 1:42.3 at 94 bpm, with a triangle head. It sits below opaque section and chord pills.
  - The transport shows "D♭ → A♭ in 8 beats". The BPM chip reads "80 · orig 94".
  - Every fader has a thumb (Drums shows the hover state with dB), and the active M button is filled.
  - There are −/+ steppers on speed, pitch and count-in, and the meter has L/R labels.
  - Micro-labels are at least 10 px at 50%.

Score round 3 on its own merits. Hold the same 9/10 bar.
