/**
 * Agent B · plan, paywall and covers against the mock API (VITE_MOCK=1).
 * Flows from design/IMPLEMENTATION-PLAN.md "B · E2E tests".
 */
import { test, expect, type Page } from "@playwright/test";

type Plan = {
  tier: "free" | "pro";
  period: "yearly" | "monthly" | null;
  status: "active" | "canceling" | "past_due" | null;
  startedAt: string | null;
  used: number;
  freeSongUsed: boolean;
};
const FREE: Plan = { tier: "free", period: null, status: null, startedAt: null, used: 0, freeSongUsed: false };
const PRO: Plan = { tier: "pro", period: "yearly", status: "active", startedAt: "2026-01-01T09:00:00.000Z", used: 10, freeSongUsed: true };

const minute = 60_000;
function song(id: string, title: string, status: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    title,
    artist: null,
    durationSec: 120,
    status,
    createdAt: new Date(Date.UTC(2026, 10, 30) - Number(id.replace(/\D/g, "") || 0) * minute).toISOString(),
    bpm: null,
    key: null,
    stems: [],
    job: null,
    artworkUrl: null,
    stemEnergy: null,
    ...extra,
  };
}
const ready = (id: string, title: string, extra: Record<string, unknown> = {}) =>
  song(id, title, "ready", {
    stems: ["vocals", "drums", "bass", "guitar", "other"],
    bpm: 110,
    key: "A minor",
    ...extra,
  });
const ART =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#e0409a"/></svg>',
  );

async function seed(
  page: Page,
  state: { plan: Plan; songs: unknown[] },
  opts: { auth?: boolean; storage?: Record<string, string> } = {},
) {
  await page.addInitScript(
    ([s, auth, storage]) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      if (auth) localStorage.setItem("timbrel-mock-auth", "1");
      localStorage.setItem("timbrel-mock-v1", JSON.stringify({ ...s, projects: {}, started: {}, checkout: null }));
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
    },
    [state, opts.auth ?? true, opts.storage ?? {}] as const,
  );
}

/** Choose stems on an unseparated card and press Separate in the picker. */
async function separate(page: Page, title: string) {
  await page
    .locator(".lib-card", { hasText: title })
    .getByRole("button", { name: "Choose stems" })
    .click();
  const picker = page.getByRole("dialog").first();
  await expect(picker).toBeVisible();
  await picker.getByRole("button", { name: /^Separate/ }).last().click();
}

/** An accepted split opens the mixer (the original plays meanwhile); go back. */
async function backToLibrary(page: Page) {
  await expect(page).toHaveURL(/\/songs\//);
  await page.getByRole("link", { name: "Back to library" }).first().click();
  await expect(page).toHaveURL(/\/$/);
}

const planCard = (page: Page) => page.locator(".tb-plan .tb-plan-full");
const paywall = (page: Page) => page.locator(".bw-dialog");

test("free song, then the second split opens the paywall; yearly checkout resumes it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await seed(page, {
    plan: FREE,
    songs: [song("s1", "First take", "uploaded"), song("s2", "Second take", "uploaded")],
  });
  await page.goto("/");
  await expect(planCard(page)).toContainText("Free");
  await expect(planCard(page)).toContainText("0 of 1 song used");

  // The free song: accepted, joins the strip, the card counts it.
  await separate(page, "First take");
  await backToLibrary(page);
  await expect(page.locator('.lib-jobrow[data-song-id="s1"]')).toBeVisible();
  await expect(planCard(page)).toContainText("1 of 1 song used");

  // The second split: 402 plan_required → paywall over the picker.
  await separate(page, "Second take");
  await expect(paywall(page)).toBeVisible();
  await expect(paywall(page)).toContainText("You’ve used your free song");
  await expect(page.getByRole("radio", { name: /Yearly/ })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: /Yearly/ })).toBeFocused();
  await expect(paywall(page)).toContainText(/Second take · \d+ stems will join the separation queue after checkout/);
  const cta = paywall(page).locator(".bw-cta");
  await expect(cta).toHaveText("Continue with yearly · $24.99");
  // No numbers for the allowance, no refund wording.
  await expect(paywall(page)).not.toContainText(/\b150\b|refund/i);

  // Billing switch morphs the CTA; switching back keeps yearly.
  await page.getByRole("radio", { name: /Monthly/ }).click();
  await expect(cta).toHaveText("Continue with monthly · $4.99");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("radio", { name: /Yearly/ })).toHaveAttribute("aria-checked", "true");
  await expect(cta).toHaveText("Continue with yearly · $24.99");

  await cta.click();
  // Provider round trip → /billing/return → back on the Library.
  await expect(page).toHaveURL(/\/$/);
  await expect(paywall(page).locator(".bw-cta-done")).toContainText("Yearly plan active", { timeout: 10_000 });
  await expect(paywall(page)).toHaveCount(0);
  const row = page.locator('.lib-jobrow[data-song-id="s2"]');
  await expect(row).toBeVisible();
  await expect(row).toBeFocused();
  await expect(planCard(page)).toContainText("Yearly plan");
  await expect(planCard(page)).toContainText("Used this month · plenty left");
  expect(errors).toEqual([]);
});

test("canceled checkout keeps the selection; nothing is queued", async ({ page }) => {
  await seed(
    page,
    { plan: { ...FREE, freeSongUsed: true }, songs: [ready("s1", "Golden Hour"), song("s2", "Rehearsal take 3", "uploaded")] },
    { storage: { "timbrel-mock-checkout": "cancel" } },
  );
  await page.goto("/");
  await separate(page, "Rehearsal take 3");
  await expect(paywall(page)).toBeVisible();
  // The free song plays on the left with solo toggles.
  await expect(paywall(page)).toContainText("Golden Hour");
  await expect(paywall(page).getByRole("button", { name: /Play Golden Hour/ })).toBeVisible();
  await page.getByRole("radio", { name: /Monthly/ }).click();
  await paywall(page).locator(".bw-cta").click();
  await expect(page).toHaveURL(/\/$/);
  const outcome = paywall(page).locator(".bw-outcome");
  await expect(outcome).toContainText("Checkout canceled");
  await expect(outcome).toContainText("Nothing was charged.");
  await expect(paywall(page)).toContainText(/Rehearsal take 3 · \d+ stems kept/);
  await expect(page.getByRole("radio", { name: /Monthly/ })).toHaveAttribute("aria-checked", "true");
  await expect(paywall(page).locator(".bw-cta")).toHaveText("Continue · $4.99");
  await expect(paywall(page).locator(".bw-cta")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(paywall(page)).toHaveCount(0);
  await expect(page.locator(".lib-jobrow")).toHaveCount(0);
  await expect(planCard(page)).toContainText("1 of 1 song used");
});

test("failed payment shows Try again and keeps the plan Free", async ({ page }) => {
  await seed(
    page,
    { plan: { ...FREE, freeSongUsed: true }, songs: [song("s2", "Rehearsal take 3", "uploaded")] },
    { storage: { "timbrel-mock-checkout": "fail" } },
  );
  await page.goto("/");
  // Upgrade from the plan card: no pending song.
  await planCard(page).getByRole("button", { name: "Upgrade" }).click();
  await expect(paywall(page)).toBeVisible();
  await expect(paywall(page).locator(".bw-pending")).toHaveCount(0);
  await paywall(page).locator(".bw-cta").click();
  await expect(page).toHaveURL(/\/$/);
  await expect(paywall(page).getByRole("alert")).toContainText("Payment didn’t go through");
  await expect(paywall(page).locator(".bw-cta")).toHaveText("Try again · $24.99");
  await expect(planCard(page)).toContainText("Free");
});

test("allowance exhausted on Pro shows the refill notice, not plans", async ({ page }) => {
  await seed(page, { plan: { ...PRO, used: 150 }, songs: [song("s2", "Rehearsal take 3", "uploaded")] });
  await page.goto("/");
  await expect(planCard(page)).toContainText("none left");
  await separate(page, "Rehearsal take 3");
  await expect(paywall(page)).toBeVisible();
  await expect(paywall(page)).toContainText("Used this month");
  await expect(paywall(page)).toContainText("Back on");
  await expect(paywall(page)).toContainText("Rehearsal take 3 stays in your library");
  await expect(page.getByRole("radio")).toHaveCount(0);
  await paywall(page).getByRole("button", { name: "Got it" }).click();
  await expect(paywall(page)).toHaveCount(0);
  await expect(page.locator(".lib-jobrow")).toHaveCount(0);
});

test("Cancel in the job strip gives the free song back", async ({ page }) => {
  await seed(page, { plan: FREE, songs: [song("s1", "First take", "uploaded")] });
  await page.goto("/");
  await separate(page, "First take");
  await backToLibrary(page);
  await expect(planCard(page)).toContainText("1 of 1 song used");
  await page.getByRole("button", { name: "Cancel First take" }).click();
  await expect(page.locator(".lib-jobrow")).toHaveCount(0);
  await expect(page.locator(".lib-card", { hasText: "First take" })).toContainText("Choose stems");
  await expect(planCard(page)).toContainText("0 of 1 song used");
});

test("generated covers vs real artwork, stem strip and card meta", async ({ page }) => {
  await seed(page, {
    plan: PRO,
    songs: [
      ready("s1", "With art", { artworkUrl: ART }),
      ready("s2", "Generated one", { stemEnergy: { vocals: 0.4, drums: 0.3, bass: 0.1, guitar: 0.1, other: 0.1 } }),
      ready("s3", "Generated two"),
      ready("s4", "Generated three"),
      song("s5", "Not split yet", "uploaded"),
      song("s6", "Broken art", "uploaded", { artworkUrl: "data:image/png;base64,AAAA" }),
    ],
  });
  await page.goto("/");
  const card = (title: string) => page.locator(".lib-card", { hasText: title });
  await expect(card("With art").locator('img[data-cover="art"]')).toBeVisible();
  await expect(card("With art").locator("svg[data-cover-family]")).toHaveCount(0);
  const families = await Promise.all(
    ["Generated one", "Generated two", "Generated three"].map((t) =>
      card(t).locator("svg[data-cover-family]").getAttribute("data-cover-family"),
    ),
  );
  expect(families.every((f) => f && f !== "mono")).toBe(true);
  // No family repeats within the previous two generated covers.
  expect(new Set(families).size).toBe(3);
  await expect(card("Not split yet").locator('svg[data-cover-family="mono"]')).toBeVisible();
  await expect(card("Not split yet")).toContainText("Not separated");
  // Expired/broken artwork falls back to the generated cover.
  await expect(card("Broken art").locator('svg[data-cover-family="mono"]')).toBeVisible();
  // 4 px stem strip: one segment per stem (4 named + Other).
  await expect(card("Generated one").locator(".lib-strip > i")).toHaveCount(5);
  await expect(card("Generated one")).toContainText("4 stems + Other");
  await expect(card("Generated one").locator(".lib-meta")).toContainText("110 bpm");
  // Open mixer → appears on hover and on keyboard focus.
  const open = card("Generated one").getByRole("link", { name: "Open Generated one in the mixer" });
  await expect(open).toHaveCSS("opacity", "0");
  await card("Generated one").hover();
  await expect(open).toHaveCSS("opacity", "1");
  // Filters show real counts.
  await expect(page.getByRole("tab", { name: /^All/ })).toContainText("6");
  await expect(page.getByRole("tab", { name: /^Ready/ })).toContainText("4");
  await expect(page.getByRole("tab", { name: /^Not separated/ })).toContainText("2");
});

test("?plan=monthly preselects monthly: after sign-in, and later once the free song is used", async ({ page }) => {
  // Signed out, free song already used: the paywall opens after sign-in.
  await seed(page, { plan: { ...FREE, freeSongUsed: true }, songs: [ready("s1", "Golden Hour")] }, { auth: false });
  await page.goto("/?plan=monthly");
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  // The paywall opens over the Library as soon as /me shows Free-used.
  await expect(page.locator(".lib-page")).toBeAttached();
  await expect(paywall(page)).toBeVisible();
  await expect(page.getByRole("radio", { name: /Monthly/ })).toHaveAttribute("aria-checked", "true");
  await expect(paywall(page).locator(".bw-cta")).toHaveText("Continue with monthly · $4.99");
  await page.keyboard.press("Escape");
  await expect(paywall(page)).toHaveCount(0);
  // Shown once; a reload doesn't reopen it.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Library", exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(paywall(page)).toHaveCount(0);
});

test("?plan= with the free song unused: the free song comes first, the preference waits", async ({ page }) => {
  await seed(page, { plan: FREE, songs: [song("s1", "First take", "uploaded")] });
  await page.goto("/?plan=monthly");
  await expect(page.getByRole("heading", { name: "Library", exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/plan=/);
  await page.waitForTimeout(500);
  await expect(paywall(page)).toHaveCount(0);
  await planCard(page).getByRole("button", { name: "Upgrade" }).click();
  await expect(page.getByRole("radio", { name: /Monthly/ })).toHaveAttribute("aria-checked", "true");
});
