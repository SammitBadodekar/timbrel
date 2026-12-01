// Captures every main screen at phone / tablet / small-laptop widths against
// the mock dev server:  VITE_MOCK=1 pnpm dev --port 5190  then  node e2e/responsive-audit.mjs
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
const BASE = process.env.BASE || "http://localhost:5190";
const out = join(process.cwd(), "e2e/screenshots/responsive");
await mkdir(out, { recursive: true });
const sizes = [["phone", 390, 844], ["tablet", 820, 1180], ["laptop", 1024, 768]];
const browser = await chromium.launch({ channel: "chrome" });
for (const [name, w, h] of sizes) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const overflow = async (label) => {
    const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (o > 0) console.log(`${name} ${label}: horizontal overflow ${o}px`);
  };
  await page.goto(BASE + "/");
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(out, `${name}-1-login.png`) });
  await overflow("login");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("heading", { name: "Library", exact: true }).waitFor();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(out, `${name}-2-library.png`) });
  await overflow("library");
  await page.getByLabel("Upload audio file").setInputFiles("e2e/fixtures/Guitar practice.wav");
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(out, `${name}-3-picker.png`) });
  await overflow("picker");
  await page.getByRole("button", { name: /^Separate\b/ }).last().click();
  const title = page.getByRole("link", { name: "Guitar practice", exact: true });
  await title.waitFor({ timeout: 20000 });
  await page.locator(".job-progress").waitFor({ state: "detached", timeout: 20000 }).catch(() => {});
  await title.click();
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(out, `${name}-4-mixer.png`) });
  await overflow("mixer");
  await ctx.close();
}
await browser.close();
console.log("done");
