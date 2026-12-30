/** The browser's copy of downloaded stems (src/lib/stemCache.ts), against a fake bucket. */
import { test, expect, type Page } from "@playwright/test";

const BUCKET = "https://bucket.example.com/timbrel-studio";
async function setup(page: Page) {
  const downloads: string[] = [];
  await page.route("https://bucket.example.com/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/timbrel-studio/separations/", "");
    downloads.push(path);
    return route.fulfill({
      status: path.includes("missing") ? 404 : 200,
      headers: { "access-control-allow-origin": "*", vary: "Origin", "content-type": "audio/webm" },
      body: `bytes of ${path}`,
    });
  });
  await page.goto("/login");
  return downloads;
}
let signature = 0;
const load = (page: Page, path: string) =>
  page.evaluate(
    async ([url]) => {
      const m = await import("/src/lib/stemCache.ts" as string);
      await m.keepSong(url);
      const text = await (await m.fetchCached(url, new AbortController().signal)).text();
      await new Promise((r) => setTimeout(r, 50));
      return text as string;
    },
    [`${BUCKET}/separations/${path}?X-Amz-Signature=${++signature}`],
  );
const call = (page: Page, fn: "forgetSong" | "clearStemCache", arg?: string) =>
  page.evaluate(
    async ([fn, arg]) => (await import("/src/lib/stemCache.ts" as string))[fn!](arg),
    [fn, arg],
  );

test("a reload with a newly signed link reuses the stem", async ({ page }) => {
  const downloads = await setup(page);
  expect(await load(page, "s1/a/stream/drums.webm")).toBe("bytes of s1/a/stream/drums.webm");
  await page.reload();
  expect(await load(page, "s1/a/stream/drums.webm")).toBe("bytes of s1/a/stream/drums.webm");
  expect(downloads).toHaveLength(1);
  // Another stem, and a new split of the same song, are different files.
  await load(page, "s1/a/stream/bass.webm");
  expect(await load(page, "s1/b/stream/drums.webm")).toBe("bytes of s1/b/stream/drums.webm");
  expect(downloads).toHaveLength(3);
});

test("failed downloads, deleted songs and signing out leave nothing behind", async ({ page }) => {
  const downloads = await setup(page);
  await load(page, "s1/a/stream/missing.webm");
  await load(page, "s1/a/stream/missing.webm");
  expect(downloads).toHaveLength(2);

  await load(page, "s1/a/stream/drums.webm");
  await load(page, "s2/a/stream/drums.webm");
  await call(page, "forgetSong", "s1");
  await load(page, "s2/a/stream/drums.webm");
  expect(downloads).toHaveLength(4);
  await load(page, "s1/a/stream/drums.webm");
  expect(downloads).toHaveLength(5);

  await call(page, "clearStemCache");
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
});

test("keeps the 15 most recently opened songs", async ({ page }) => {
  const downloads = await setup(page);
  for (let i = 1; i <= 15; i++) await load(page, `s${i}/a/stream/drums.webm`);
  await load(page, "s1/a/stream/drums.webm"); // reopened, so s2 is now the oldest
  await load(page, "s16/a/stream/drums.webm");
  expect(downloads).toHaveLength(16);
  await load(page, "s1/a/stream/drums.webm");
  expect(downloads).toHaveLength(16);
  await load(page, "s2/a/stream/drums.webm");
  expect(downloads).toHaveLength(17);
});
