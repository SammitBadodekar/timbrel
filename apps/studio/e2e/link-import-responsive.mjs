// Link import responsive check: VITE_MOCK=1 pnpm dev, then node e2e/link-import-responsive.mjs e2e/screenshots/link-import
import { chromium } from "@playwright/test";
const out = process.argv[2];
const browser = await chromium.launch({ channel: "chrome" });
for (const [name, w, h] of [["phone-360", 360, 780], ["tablet-768", 768, 1024], ["laptop-1024", 1024, 768]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.addInitScript(() => {
    localStorage.setItem("timbrel-mock-auth", "1");
    localStorage.setItem("timbrel-mock-v1", JSON.stringify({ credits: 3, songs: [], projects: {}, started: {}, ledger: [] }));
  });
  await page.goto("http://localhost:5173/");
  await page.getByRole("heading", { name: "Library" }).waitFor();
  await page.evaluate(() => {
    const d = new DataTransfer(); d.setData("text/plain", "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC");
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true }));
  });
  await page.locator(".lib-import-job").waitFor();
  await page.waitForTimeout(1500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const btn = await page.getByRole("button", { name: "Paste a Spotify link" }).boundingBox();
  console.log(name, "overflow", overflow, "button", btn && [Math.round(btn.width), Math.round(btn.height)]);
  await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
}
await browser.close();
