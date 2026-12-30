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

test("the cover's flight is never cut short, opening or closing", async ({ page }) => {
  await seed(page);
  // Record each page transition: how long it ran and where the cover ended.
  await page.addInitScript(() => {
    const w = window as unknown as { flights: { ms: number; left: number; types: string[] }[] };
    w.flights = [];
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((arg: never) => {
      const t = start(arg) as ViewTransition & { types?: Set<string> };
      let began = 0,
        left = NaN;
      const types = [...(t.types ?? [])];
      const follow = () => {
        const m = getComputedStyle(document.documentElement, "::view-transition-group(track-s1)").transform;
        if (m.startsWith("matrix")) left = new DOMMatrix(m).e;
        if (began >= 0) requestAnimationFrame(follow);
      };
      void t.ready.then(() => {
        began = performance.now();
        follow();
      });
      void t.finished.then(() => {
        w.flights.push({ ms: performance.now() - began, left, types });
        began = -1;
      });
      return t;
    }) as typeof document.startViewTransition;
  });
  await page.goto("/");
  const flights = () =>
    page.evaluate(() => (window as unknown as { flights: { ms: number; left: number; types: string[] }[] }).flights);
  const cover = page.locator('[data-song-id="s1"] .lib-cover-link');
  const cardLeft = (await cover.boundingBox())!.x;

  await cover.click();
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
  const headerLeft = (await page.locator(".mx-cover").boundingBox())!.x;
  const open = (await flights()).find((f) => f.types.includes("open-song"))!;
  expect(open.ms).toBeGreaterThan(380);
  expect(Math.abs(open.left - headerLeft)).toBeLessThan(12);

  await page.getByRole("link", { name: "Back to library" }).click();
  await expect.poll(async () => (await flights()).some((f) => f.types.includes("close-song"))).toBe(true);
  const close = (await flights()).find((f) => f.types.includes("close-song"))!;
  expect(close.ms).toBeGreaterThan(380);
  expect(Math.abs(close.left - cardLeft)).toBeLessThan(12);
});
