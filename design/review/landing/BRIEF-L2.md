# Design council: Timbrel landing page, round 2 (pass bar 9.5)

You are one of two independent senior reviewers; you don't see the other's output. **9.5/10 is the bar.** A 9.5 means you'd put it in a top-tier portfolio as it is, next to Linear, Family, Raycast or Clerk marketing pages, with nothing left to send back. Don't inflate.

## Context
- Read `/Users/sammitbadodekar/timbrel/design/review/BRIEF.md` for the product and the chosen visual direction (dark "studio at night", colour means sound, Inter Tight / Instrument Serif italic / Geist Mono). Also read `DESIGN-PRINCIPLES.md` in that folder.
- The build spec for this page is `/Users/sammitbadodekar/timbrel/design/landing/BRIEF-BUILD.md`.
- The founder explicitly chose the Pink-Floyd-style equilateral prism hero.
- The product demos are faux UI built with the "stageshow" approach: a believable product, simplified, framed with intent, every motion with a cause.

## What to review (`/Users/sammitbadodekar/timbrel/design/review/landing/v2/`)
- `landing-1440.png` (1440×5503) and `landing-390.png` (390×8393) are full pages, and they're tall. **View them in sections**, e.g. crop with `sips` or `ffmpeg` to 1440×900 slices into a temp dir.
- `landing-820.png` and `landing-1024.png`: tablet and small laptop.
- `hero-1440.png` and `hero-390.png`: hero crops.
- `demo-split.png`, `demo-practice.png` and `demo-link.png`: poster frames of the three animated demos.
- `film/`: contact sheets of each demo's animation, to judge the motion.
- The source is in `/Users/sammitbadodekar/timbrel/apps/web/src/`, if you want to check copy or structure.

## Required references (you must actually visit these)
- benji.org/family-values
- transitions.dev
- vibrant.design (landing pages)
- dribbble.com: search for music/audio SaaS landing pages. If it blocks fetching, say so and use your own knowledge.

## Output (exactly this)
For each section (nav + hero, Split demo, Practice demo, Spotify link demo, details/bento, pricing, FAQ + footer, and mobile 390 as its own item):

```
### <section>
Score: X/10 · passes 9.5? yes/no
Strengths: 2–3 bullets
Blocking issues: numbered, each with a concrete fix (element, change, values/copy)
Motion notes: (cite transitions.dev / family-values)
```

Then give an **Overall** score and the **top 5 changes**, ranked by impact. Be specific and blunt. Don't edit any files.

## Round 2 context
Judge on the page's own merits; round 1's merged notes are in `/Users/sammitbadodekar/timbrel/design/landing/FIXES-L1.md`, for context only.

**The founder changed pricing; critique the execution, not the model.**
- There is ONE plan: Yearly $24.99 (preselected and prioritised) or Monthly $4.99.
- Both have the same month-to-month allowance, worded vaguely on purpose ("hundreds of songs every month"); it refills monthly with no rollover.
- The free tier is one song.
- 7–12 stems count as 2 songs, and failed splits don't count.
- No refund wording appears anywhere, by design.

**Legal pages:** `/terms`, `/privacy`, `/cookies` and `/acceptable-use` exist and are linked from the footer. They're drafts pending legal review, and out of scope for scoring.

**Prism:** the ray order (spectral: vocals, guitar, piano, drums, …) is the founder's chosen prism look.
