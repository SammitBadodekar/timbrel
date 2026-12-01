# Landing: re-verification of the remaining sections (same rules as BRIEF-VERIFY-L3.md)

Your minimal fixes are applied, and all captures, films and posters in `landing/v3/` are re-shot. Check **only your listed items**. Don't re-open sections that already passed, and don't add non-severe requests.

## Lead rulings (final)
- **Spotify demo, 390.** L1's "about 70% width" applies to **wide** layouts only. At 390 the demo uses the shared compact framing (M2), so it doesn't shrink to about 250 px.
- **Pricing CTA.** The subscription checkout comes with the backend work. The CTA now links to an existing app route that carries the plan: `${APP_URL}/?plan=yearly|monthly`. Treat the choice carried through the URL as R1 Done.

## Opus 5.5 (O): Split, Spotify link, Mobile 390
- **Split and 390:** the `month. 7–12` space now renders (`dist/index.html` contains `month. <span class="nowrap">7–12`). Check `landing-1440.png` and `landing-390.png`.
- **Spotify link:** the picker fold's opacity is now `150ms ease-out 190ms`. Check `film/link-1280.png` between 4.6 and 5.2 s: neither "4 selected" nor Separate should appear outside the row.

## GPT-6.2 Sol (G): Split, Practice, Spotify link, Bento, Pricing, FAQ + footer, Mobile 390
- **Split:** the space fix, as above.
- **Practice:** the wrap flash is now 150 ms in total. At 390, a section name that doesn't fit is hidden whole, so it never reads "Vers.". See `film/practice-390.png` and `film/practice-1280.png`.
- **Spotify link:** the footer arrives only after the row has made room; see `film/link-1280.png` at 4.8 and 5.2 s. The compact width follows the ruling above.
- **Bento:** GPU 2 is empty during "Waiting for a GPU…". "Night drive" appears on GPU 2 only at the handoff to "Moved to GPU 2 · starting". The full-page captures are taken after the swap has settled.
- **Pricing:** the CTA href is `…/?plan=yearly` (default) or `…/?plan=monthly`, following the radio. See the ruling above. Source: `apps/web/src/components/Pricing.astro`.
- **FAQ:** the copy reads "Either billing period includes…". No "both plans" or "two plans" wording remains.
- **Mobile 390:** covered by the Practice label fix and the Spotify ruling.

## Output
One line per section: **PASS / NOT YET** with evidence. End with **"All sections pass: YES / NO"**. Don't edit files.
