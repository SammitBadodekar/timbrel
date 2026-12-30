/** Library → mixer: nothing lighter than the app may show between the two screens. */
import { test, expect, type Page } from "@playwright/test";

async function seed(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("vt-seeded")) return;
    sessionStorage.setItem("vt-seeded", "1");
    localStorage.setItem("timbrel-mock-auth", "1");
    localStorage.setItem(
      "timbrel-mock-v1",
      JSON.stringify({
        plan: { tier: "pro", period: "yearly", status: "active", startedAt: "2026-01-01T09:00:00.000Z", used: 1, freeSongUsed: true },
        songs: [
          {
            id: "s1", title: "Night drive", artist: null, durationSec: 12, status: "ready",
            createdAt: "2026-11-30T00:00:00.000Z", bpm: 110, key: "A minor",
            stems: ["vocals", "drums", "other"], job: null, artworkUrl: null, stemEnergy: null,
          },
        ],
        projects: {}, started: {}, checkout: null,
      }),
    );
  });
}

test("the library keeps its dark shell until the song page is ready", async ({ page }) => {
  await seed(page);
  await page.goto("/");
  const card = page.locator('[data-song-id="s1"] .lib-cover-link');
  await expect(card).toBeVisible();
  expect(
    await page.evaluate(() => [document.documentElement, document.body].map((e) => getComputedStyle(e).backgroundColor)),
  ).toEqual(["rgb(11, 11, 10)", "rgb(11, 11, 10)"]);

  // On every DOM change, the library must be inside its shell.
  await page.evaluate(() => {
    const w = window as unknown as { bare: number };
    w.bare = 0;
    new MutationObserver(() => {
      if (document.querySelector(".lib-grid") && !document.querySelector(".tb-shell")) w.bare++;
    }).observe(document.body, { childList: true, subtree: true });
  });
  await card.click();
  await expect(page.locator(".mx-title h1")).toContainText("Night drive");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
  expect(await page.evaluate(() => (window as unknown as { bare: number }).bare)).toBe(0);
});

test("changing pages is immediate: no animation in between", async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    const w = window as unknown as { animated: number };
    w.animated = 0;
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((arg: never) => {
      w.animated++;
      return start(arg);
    }) as typeof document.startViewTransition;
  });
  await page.goto("/");
  await page.locator('[data-song-id="s1"] .lib-cover-link').click();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
  await page.getByRole("link", { name: "Back to library" }).click();
  await expect(page.locator('[data-song-id="s1"]')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { animated: number }).animated)).toBe(0);
});
