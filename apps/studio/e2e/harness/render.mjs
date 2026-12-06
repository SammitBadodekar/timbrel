// Renders brand Shorts listed in a JSON file through short.html in system Chrome.
//   node e2e/harness/render.mjs <posts.json> <outDir> [id ...]
// Needs a Vite dev server for apps/studio on :5174 (pnpm exec vite --port 5174).
import { chromium } from "@playwright/test";
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { join } from "node:path";
const [postsFile, outDir, ...only] = process.argv.slice(2);
const posts = JSON.parse(await readFile(postsFile, "utf8"));
await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.error("pageerror", e.message));
await page.goto("http://localhost:5174/e2e/harness/short.html");
await page.waitForFunction(() => window.harnessReady === true, null, { timeout: 60_000 });
for (const p of posts) {
  if (only.length && !only.includes(p.id)) continue;
  const file = join(outDir, `${p.id}.mp4`);
  if (!only.length && (await access(file).then(() => true, () => false))) continue;
  const t0 = Date.now();
  try {
    const r = await page.evaluate((o) => window.renderShort(o), p.render);
    await writeFile(file, Buffer.from(r.b64, "base64"));
    await writeFile(join(outDir, `${p.id}.plan.json`), JSON.stringify(r.plan, null, 1));
    console.log(p.id, "ok", ((Date.now() - t0) / 1000).toFixed(1) + "s", r.plan.segments.map((s) => s.label).join(" | "));
  } catch (e) {
    console.error(p.id, "FAILED", e.message.split("\n")[0]);
  }
}
await browser.close();
