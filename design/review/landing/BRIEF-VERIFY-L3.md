# Landing page: VERIFICATION round (L3)

This is not an open review. In round L2 you gave a list of blocking issues. The lead merged both reviewers' lists into one numbered checklist, `/Users/sammitbadodekar/timbrel/design/landing/FIXES-L2.md`, and settled the disagreements between you. Those settlements are final. Every ID is now implemented. The new captures are in `/Users/sammitbadodekar/timbrel/design/review/landing/v3/`, the film contact sheets are in `v3/film/`, and the source is in `/Users/sammitbadodekar/timbrel/apps/web/src/`.

## Your job
1. Read FIXES-L2.md. Your items are the IDs tagged with your letter, plus every **B** (both) item and every untagged item. Opus 5.5 is **O**; GPT-6.2 Sol is **G**.
2. For each ID, check the relevant capture, film sheet or source, and mark it **Done**, **Partly** or **Not done**, with one line of evidence.
3. Score each section: Nav + hero, Split, Practice, Spotify link, Bento, Pricing, FAQ + footer, Mobile 390. **A section passes (≥ 9.5) when all your IDs for it are Done and there's no SEVERE new issue.**

## Severe means only:
- a broken or contradictory state;
- illegible text or controls;
- a visible rendering bug, cropping accident or overlap;
- a regression;
- a violation of product facts: the pricing model, no refund wording, and colour means sound.

Preferences and new ideas go under **Non-blocking notes** and don't lower the score. Don't reverse a FIXES-L2 decision.

## Lead rulings you must accept
- The pricing heading changed to "One plan. Pay yearly or monthly." to satisfy R3, which allows only one free-song mention inside pricing.
- The Split demo's opening beat shows the file alone on an otherwise empty pane by design (S1).
- The prism ray order is the founder's choice.
- The legal pages are out of scope.

Long PNGs should be viewed in slices.

## Output
For each section:

```
### <section> · Score X/10 · PASS / NOT YET
| ID | Done / Partly / Not done | evidence |
Severe new issues: …
Non-blocking notes: …
```

End with **Overall**, the **exact minimal fixes** for any section that isn't passing, and the line **"All sections pass: YES / NO"**. Don't edit any files.
