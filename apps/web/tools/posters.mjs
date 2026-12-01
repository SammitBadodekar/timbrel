// Refresh the demo posters in public/demos: each scene's poster frame (what
// reduced motion shows), at the wide and compact sizes, as WebP at 2x.
// The landing's server HTML shows these until the islands hydrate.
//
//   pnpm --filter web dev
//   node tools/posters.mjs [http://localhost:3000]
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launch } from "./stageshow/browser.mjs";

const base = process.argv[2] ?? "http://localhost:3000";
const out = resolve(dirname(fileURLToPath(import.meta.url)), "../public/demos");
const browser = await launch();
for (const demo of ["split", "practice", "link"]) {
  for (const [size, width] of [["wide", 1280], ["compact", 390]]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
    await page.goto(`${base}/rehearsal/${demo}`, { waitUntil: "networkidle" });
    await page.waitForSelector(".ss-stage[data-still]");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(600);
    const png = await page.locator(".ss-fit").first().screenshot({ omitBackground: true });
    const webp = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext("2d").drawImage(img, 0, 0);
      return c.toDataURL("image/webp", 0.86).split(",")[1];
    }, png.toString("base64"));
    const file = `${out}/${demo}-${size}.webp`;
    writeFileSync(file, Buffer.from(webp, "base64"));
    console.log(file, Math.round(Buffer.from(webp, "base64").length / 1024) + " KB");
    await page.close();
  }
}
await browser.close();
