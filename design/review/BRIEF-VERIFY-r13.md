# Design council: VERIFICATION round (r13)

This is not an open review. In round 12 you gave a list of blocking issues. The lead merged both reviewers' lists into one numbered checklist, `FIXES-r12.md` (same folder), and settled the places where you and the other reviewer disagreed. Those settlements are final. Every item is now implemented in `r13/`.

## Your job
1. Read `FIXES-r12.md`. Your items are the IDs tagged with your letter, plus every **B** (both) item. Opus 5.5 is **O**; GPT-6.2 Sol is **G**.
2. For each of your IDs, open the relevant PNG in `r13/` and mark it **Done**, **Partly** or **Not done**, with one line of evidence.
3. Score each screen. **A screen passes (≥ 9.5) when all your IDs for that screen are Done and you see no SEVERE new issue.**

## What counts as severe
Only these block a pass:
- a broken or contradictory state, e.g. numbers that don't add up, or a control that claims something false;
- text or controls that are illegible;
- a regression of something that worked before;
- a clear violation of the product facts in BRIEF.md and BRIEF-r11.md (pricing model, colour means sound).

Preferences, alternative copy, "could be tighter" and new polish ideas are **not** severe. List them separately under "Non-blocking notes", and they don't lower the score. Don't reverse a decision recorded in FIXES-r12.md.

## Lead rulings you must accept
- **A8:** in 01c the error row pushes the resend line down. The code cells stay fixed between 01b and 01c, which beats matching the resend line's position exactly.
- **C5:** the hover state shows the tooltip "Back to loop start · bar 39".
- **Ray order and the separate "add a song" band:** both are founder decisions.

The logo (`00`) and the new `07-stem-palette.png` board (item D13) are included for completeness.

## Output (exactly this)
For each screen (00, 01, 01b, 01c, 02, 02s, 03, 03b, 04, 05, 06, 07):

```
### <screen> · Score X/10 · PASS / NOT YET
| ID | Done / Partly / Not done | evidence |
Severe new issues: (none, or the list)
Non-blocking notes: (optional)
```

End with **Overall**, and for any screen that isn't passing, the **exact minimal fixes** needed to pass. Don't edit any files.
