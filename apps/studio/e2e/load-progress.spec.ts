/** Audio download progress (src/lib/loadProgress.ts) behind the mixer's loading state. */
import { test, expect } from "@playwright/test";

test("reads the whole body and reports how much has arrived", async ({ page }) => {
  await page.goto("/login");
  const run = (withSize: boolean) =>
    page.evaluate(async (withSize) => {
      const { readWithProgress } = await import("/src/lib/loadProgress.ts" as string);
      const body = new ReadableStream({
        start(c) {
          for (let i = 0; i < 4; i++) c.enqueue(new Uint8Array(25).fill(i));
          c.close();
        },
      });
      const seen: number[] = [];
      const headers: HeadersInit = withSize ? { "content-length": "100" } : {};
      const bytes = await readWithProgress(new Response(body, { headers }), (f: number) => seen.push(f));
      return { seen, bytes: [...new Uint8Array(bytes)].filter((_, i) => i % 25 === 0), size: bytes.byteLength };
    }, withSize);
  expect(await run(true)).toEqual({ seen: [0.25, 0.5, 0.75, 1, 1], bytes: [0, 1, 2, 3], size: 100 });
  expect(await run(false)).toEqual({ seen: [1], bytes: [0, 1, 2, 3], size: 100 });
});

test("quick loads report nothing; slow ones do, until stopped", async ({ page }) => {
  await page.goto("/login");
  const totals = await page.evaluate(async () => {
    const { trackProgress } = await import("/src/lib/loadProgress.ts" as string);
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const quick: number[] = [],
      slow: number[] = [];
    const a = trackProgress(["x"], (p: { total: number }) => quick.push(p.total));
    a.set("x", 1);
    a.stop();
    const b = trackProgress(["x", "y"], (p: { total: number }) => slow.push(p.total));
    b.set("x", 1);
    await wait(400);
    b.stop();
    b.set("y", 1);
    await wait(400);
    return { quick, slow };
  });
  expect(totals).toEqual({ quick: [], slow: [0.5] });
});
