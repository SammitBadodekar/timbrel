// Throwaway: screenshots of the stem picker (board 03) in mock mode.
// Run: VITE_MOCK=1 pnpm dev --port 5183   then   node e2e/picker.screens.mjs
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const base = process.env.PICKER_URL ?? "http://localhost:5183";
const out = join(process.cwd(), "e2e/screenshots/picker");
await mkdir(out, { recursive: true });
const reduced = process.argv.includes("--reduced");
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: reduced ? "reduce" : "no-preference",
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.addInitScript(() => localStorage.setItem("timbrel-mock-auth", "1"));
await page.goto(base + "/");
await page.waitForLoadState("networkidle");
const settle = () =>
  page.waitForFunction(
    () => !document.getAnimations().some((a) => a.playState === "running"),
    null,
    { timeout: 5000 },
  ).catch(() => {});
const shot = async (name) => {
  await settle();
  await page.waitForTimeout(120);
  await page.screenshot({ path: join(out, name) });
  console.log("saved", join(out, name));
};

await page
  .locator('input[type="file"]')
  .first()
  .setInputFiles("e2e/fixtures/Guitar practice.wav");
const dialog = page.getByRole("dialog");
await dialog.waitFor();
await shot(`01-first-open${reduced ? "-reduced" : ""}.png`);
if (reduced) {
  console.log("focused:", await page.evaluate(() => document.activeElement?.textContent));
  await browser.close();
  process.exit(0);
}

// Board state: Band, customize open, guitar split by role.
await dialog.getByRole("button", { name: /^Band/ }).click();
await dialog.getByRole("button", { name: /Customize stems/ }).click();
await shot("02-customize-band.png");
await dialog.getByRole("button", { name: /Split guitar/ }).click();
await page.getByRole("menuitem", { name: /lead \+ rhythm/ }).hover();
await shot("03-split-menu.png");
await page.getByRole("menuitem", { name: /lead \+ rhythm/ }).click();
await page.mouse.move(10, 10);
await shot("04-board-state.png");

// Hover a split action that does not cross a tier.
await dialog.getByRole("button", { name: /Restore full guitar/ }).hover();
await shot("05-hover-restore.png");

// Replace with acoustic.
await dialog.getByRole("button", { name: /Replace with acoustic/ }).click();
await page.mouse.move(10, 10);
await shot("06-replaced-acoustic.png");

// Search + overlap in results.
await dialog.getByPlaceholder(/Search \d+ instruments/).fill("kick");
await dialog.getByRole("button", { name: /^Kick/ }).click();
await shot("07-search-overlap.png");
await dialog.getByPlaceholder(/Search \d+ instruments/).fill("");
await dialog.getByRole("button", { name: /Browse all/ }).click();
await shot("08-browse.png");
await dialog.getByRole("button", { name: /Browse all/ }).click();

// Back to the board selection, then submit.
await dialog.getByRole("button", { name: /^Band/ }).click();
await dialog.getByRole("button", { name: /Split guitar/ }).click();
await page.getByRole("menuitem", { name: /lead \+ rhythm/ }).click();
await dialog.getByRole("button", { name: /^Separate/ }).click();
await page.waitForTimeout(60);
await page.screenshot({ path: join(out, "09-separating.png") });
await dialog.waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
await shot("10-after-submit.png");

console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no page errors");
await browser.close();
