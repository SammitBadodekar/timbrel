/**
 * Agent C · picker cost wording (03/03b), mixer chords + loop (04) and the
 * sign-in states (01–01c). Mock API only; runs offline.
 */
import { test, expect, type Page } from "@playwright/test";

const signedIn = (page: Page, state?: unknown) =>
  page.addInitScript((seed) => {
    if (sessionStorage.getItem("c-seeded")) return;
    sessionStorage.setItem("c-seeded", "1");
    localStorage.setItem("timbrel-mock-auth", "1");
    if (seed) localStorage.setItem("timbrel-mock-v1", JSON.stringify(seed));
  }, state ?? null);

test("stem picker: cost on the CTA, Other included, action grammar, modified preset", async ({
  page,
}) => {
  await signedIn(page);
  await page.goto("/");
  await page.getByLabel("Upload audio file").setInputFiles("e2e/fixtures/Guitar practice.wav");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: /What do you/ })).toBeVisible();

  // Collapsed (03): preset cards say what they include and what they count as.
  await dialog.getByRole("button", { name: /^Band\b/ }).click();
  await expect(dialog.getByRole("button", { name: /^Band\b/ })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByRole("button", { name: /^Drummer\b/ })).toContainText("Counts as 2 songs");
  // The cost is said once, on the CTA.
  const cta = dialog.getByRole("button", { name: "Separate 5 stems · 1 song" });
  await expect(cta).toBeVisible();
  await expect(dialog.getByText("Other · included")).toBeVisible();
  await expect(dialog.getByText("1–6 stems · counts as 1 song")).toBeVisible();
  await expect(dialog.getByText("7–12 stems · counts as 2 songs")).toBeVisible();
  await expect(dialog.locator(".pk-status")).toHaveText(
    /left this month|free song|Free song used/,
  );
  // One explanation for Other, as a tooltip on its segment.
  await dialog.getByLabel("Other contains the rest of the mix.").focus();
  await expect(page.getByRole("tooltip")).toHaveText("Other contains the rest of the mix.");
  await expect(dialog.getByRole("meter", { name: "Stems selected" })).toHaveAttribute(
    "aria-valuenow",
    "5",
  );

  // Customize (03b): presets become pills; actions read "verb · N stems · cost".
  await dialog.getByRole("button", { name: /Customize stems/ }).click();
  await expect(dialog.getByRole("button", { name: /Customize stems/ })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(dialog.getByRole("button", { name: "Split vocals · 6 stems · 1 song" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Split the kit · 9 stems · 2 songs" })).toBeVisible();
  await expect(dialog.getByText("Keys", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Split the kit · 9 stems · 2 songs" }).click();
  // Focus lands on the first new chip; the CTA and preset follow.
  await expect(dialog.getByRole("button", { name: "Kick", exact: true })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Separate 9 stems · 2 songs" })).toBeVisible();
  // Band with the kit split is exactly the Drummer preset.
  await expect(dialog.getByRole("button", { name: /^Drummer\b/ })).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "Use full kit · 5 stems · 1 song" }).click();
  await expect(dialog.getByRole("button", { name: "Separate 5 stems · 1 song" })).toBeVisible();
  // Any other change keeps the preset it started from: "Band · modified".
  await dialog.getByRole("button", { name: "Organ", exact: true }).click();
  await expect(dialog.getByRole("button", { name: /^Band · modified/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Separate 6 stems · 1 song" })).toBeVisible();
  await dialog.getByRole("button", { name: "Organ", exact: true }).click();
  await expect(dialog.getByRole("button", { name: /^Band\b/ })).toHaveAttribute("aria-pressed", "true");

  // Guitar: split by role, then the options disclosure offers the other ways.
  const splitGuitar = dialog.getByRole("button", { name: /^Split guitar · 6 stems · 1 song/ });
  await splitGuitar.click();
  await page.getByRole("menuitem", { name: /lead \+ rhythm/ }).click();
  await expect(dialog.getByRole("button", { name: "Lead guitar", exact: true })).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Rhythm guitar", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await dialog.getByRole("button", { name: "Guitar options" }).click();
  await expect(
    dialog.getByRole("button", { name: "Use one acoustic track · 5 stems · 1 song" }),
  ).toBeVisible();

  // The tray never exceeds the viewport minus 64 px; the footer stays on screen.
  const box = (await dialog.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.height).toBeLessThanOrEqual(viewport.height - 64 + 1);
  await expect(dialog.getByRole("button", { name: /^Separate \d+ stems/ })).toBeInViewport();
});

const now = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
const mixerSeed = {
  credits: 0,
  songs: [
    {
      id: "golden",
      title: "Golden Hour",
      artist: "JVKE",
      durationSec: 96,
      status: "ready",
      createdAt: now,
      bpm: 120,
      key: "C major",
      stems: ["vocals", "drums", "bass", "lead-guitar", "rhythm-guitar", "piano", "other"],
      job: null,
    },
  ],
  projects: {
    golden: {
      mixer: { vocals: { gain: 0.84, muted: true, soloed: false, pan: 0 } },
      tempoKey: { tempoRatio: 1, semitones: -2 },
      loops: [],
      beatGridOffsetSec: 0,
    },
  },
  started: {},
  ledger: [],
};

test("mixer: cover title, chord summaries, loop grips + hint, back-to-loop tooltip", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signedIn(page, mixerSeed);
  await page.goto("/songs/golden");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
  await expect(page.locator(".mx-sub")).toContainText("6 stems + Other");
  await expect(page.locator(".mx-cover")).toBeVisible();
  await expect(page.locator(".mx-strip-head").filter({ hasText: "Vocals" })).toContainText("Muted");

  // Full zoom on a long song: one summary per section, repeats folded ("×4").
  const sums = page.locator(".mx-chord-sum");
  await expect(sums).toHaveCount(3);
  await expect(sums.first()).toContainText("×4");
  await expect(sums.first().locator(".mx-chord-token").first()).toHaveText("B♭");
  // The sounding chord is a real block at its beat position.
  await expect(page.locator(".mx-chord-now")).toHaveText("B♭");

  // Loop a section: dashed guides, grips, the tag in the section and the hint.
  await page.getByRole("button", { name: "Loop section B", exact: true }).click();
  await expect(page.locator(".mx-loop-guide")).toHaveCount(2);
  await expect(page.locator(".mx-loop-tag")).toHaveText("Bars 17–32");
  const end = page.getByRole("slider", { name: "Loop end" });
  await expect(end).toHaveAttribute("aria-valuetext", "Loop end · after bar 32");
  const hint = page.locator(".mx-loop-hint").nth(1);
  await expect(hint).toHaveCSS("opacity", "0");
  await end.focus();
  await expect(hint).toHaveCSS("opacity", "1");
  await expect(hint).toHaveText("Loop end · after bar 32");
  // The hint lives in the ruler row; it never covers Sections.
  const ruler = (await page.locator(".mx-ruler").boundingBox())!;
  const hb = (await hint.boundingBox())!;
  expect(hb.y + hb.height).toBeLessThanOrEqual(ruler.y + ruler.height + 0.5);
  await page.keyboard.press("ArrowRight");
  await expect(end).toHaveAttribute("aria-valuetext", "Loop end · after bar 33");
  await expect(page.getByRole("button", { name: "Loop", exact: true })).toContainText("Loop on");
  // Grips are 12×16 inside 32×32 targets.
  const target = (await end.boundingBox())!;
  expect(Math.round(target.width)).toBe(32);
  expect(Math.round(target.height)).toBe(32);

  // Inside the loop, back/restart names its exact destination.
  await page.getByRole("button", { name: "Loop section B", exact: true }).click();
  const track = (await page.locator(".mx-ruler .mx-track").boundingBox())!;
  await page.mouse.click(track.x + (track.width * 41.2) / 96, track.y + 6);
  const back = page.getByRole("button", { name: "Back to loop start · bar 17" });
  await expect(back).toBeVisible();
  await back.hover();
  await expect(page.getByRole("tooltip")).toHaveText("Back to loop start · bar 17");
  // Ruler numerals step aside near the playhead cap.
  await expect(page.locator(".mx-tick-label[data-near='true']")).toHaveCount(1);
  await expect(page.locator(".mx-tick-label[data-near='true']")).toHaveText("21");
});

test("mixer: a longer chord name never moves the speed and pitch buttons", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.goto("/songs/demo");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled({ timeout: 30_000 });
  for (const width of [1280, 1440, 1680]) {
    await page.setViewportSize({ width, height: 800 });
    const moved = await page.evaluate(() => {
      const chord = document.querySelector(".mx-now-chord")!;
      const row = document.querySelector(".mx-transport")!;
      const slower = document.querySelector('[aria-label="Slower"]')!;
      const text = chord.textContent;
      const seen = ["—", "C", "D♯sus4", "G♭maj7"].map((name) => {
        chord.textContent = name;
        return slower.getBoundingClientRect().x;
      });
      const overflow = row.scrollWidth - row.clientWidth;
      chord.textContent = text;
      return { shift: Math.max(...seen) - Math.min(...seen), overflow };
    });
    expect(moved).toEqual({ shift: 0, overflow: 0 });
  }
});

test("sign-in: merged free-song line, demo header controls, check-email and wrong-code states", async ({
  page,
}) => {
  await page.goto("/login");
  await expect(page.getByText(/Your first song is free, no card needed\./)).toBeVisible();
  await expect(page.getByText("First song free · no card required")).toHaveCount(0);
  // Play/pause lives in the demo header; pills solo and keep a selected outline.
  await page.getByRole("button", { name: "Solo vocals" }).click();
  await expect(page.getByRole("button", { name: "Solo vocals" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Soloing vocals")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause demo" })).toBeVisible();
  await page.getByRole("button", { name: "Solo vocals" }).click();
  await expect(page.getByText("Full mix")).toBeVisible();
  await page.getByRole("button", { name: "Pause demo" }).click();
  await expect(page.getByRole("button", { name: "Play demo" })).toBeVisible();

  await page.getByLabel("Email address").fill("maya@studio.fm");
  await page.getByRole("button", { name: "Send sign-in code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByText(/^Resend code in \d:\d\d$/)).toBeVisible();
  await expect(page.getByText("Or tap the sign-in link in that email")).toBeVisible();
  await expect(page.locator("#sign-in-code")).toBeFocused();
  await page.locator("#sign-in-code").fill("482917");
  await expect(page.locator("#code-status")).toContainText("That code didn’t match. Try again.");
  await expect(page.locator("#code-status")).toContainText("4 attempts left");
  // Whole-cell selection, the group ring + halo.
  await expect(page.locator(".code-group")).toHaveClass(/is-all/);
  await expect(page.locator(".code-cell.is-selected")).toHaveCount(6);
});
