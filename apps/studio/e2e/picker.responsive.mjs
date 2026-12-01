// Throwaway: the stem picker at every responsive size, in mock mode.
// Run: VITE_MOCK=1 pnpm dev --port 5193   then   node e2e/picker.responsive.mjs
// Prints page/dialog horizontal overflow and any touch target under 44 px.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const base = process.env.PICKER_URL ?? "http://localhost:5193";
const out = join(process.cwd(), "e2e/screenshots/picker-responsive");
await mkdir(out, { recursive: true });
const sizes = [
  ["phone", 360, 780],
  ["phone", 390, 844],
  ["phone", 430, 932],
  ["tablet", 768, 1024],
  ["tablet", 820, 1180],
  ["laptop", 1024, 768],
  ["laptop", 1180, 820],
  ["desktop", 1440, 900],
];
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const problems = [];
for (const [kind, w, h] of sizes) {
  const touch = kind === "phone" || kind === "tablet";
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 2,
    hasTouch: touch,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem("timbrel-mock-auth", "1"));
  await page.goto(base + "/");
  await page.waitForLoadState("networkidle");
  const settle = () =>
    page
      .waitForFunction(
        () => !document.getAnimations().some((a) => a.playState === "running"),
        null,
        { timeout: 5000 },
      )
      .catch(() => {});
  const tag = `${kind}-${w}x${h}`;
  const shot = async (name) => {
    await settle();
    await page.waitForTimeout(120);
    await page.screenshot({ path: join(out, `${tag}-${name}.png`) });
  };
  const audit = async (label) => {
    const r = await page.evaluate((checkTargets) => {
      const page = document.documentElement.scrollWidth - window.innerWidth;
      const dialog = document.querySelector(".pk-dialog");
      const body = dialog?.querySelector(".pk-body");
      const inner = body ? body.scrollWidth - body.clientWidth : 0;
      const box = dialog?.getBoundingClientRect();
      const off = box ? Math.max(0, box.right - window.innerWidth, -box.left) : 0;
      const small = [];
      if (checkTargets)
        for (const el of document.querySelectorAll(
          ".pk-dialog button, .pk-dialog input, .pk-sheet button",
        )) {
          const b = el.getBoundingClientRect();
          if (!b.width || el.closest("[inert], .pk-search")) continue;
          const after = getComputedStyle(el, "::after");
          const hitH = after.content !== "none" ? Math.max(b.height, 44) : b.height;
          const hitW = after.content !== "none" ? Math.max(b.width, 44) : b.width;
          if (hitH < 44 || hitW < 44)
            small.push(`${(el.textContent || el.getAttribute("aria-label") || el.className).trim().slice(0, 24)} ${Math.round(b.width)}×${Math.round(b.height)}`);
        }
      return { page, inner, off, width: box?.width, small };
    }, touch);
    const line = `${tag} ${label}: page overflow ${r.page}px, dialog inner overflow ${r.inner}px, off-screen ${r.off}px, dialog ${Math.round(r.width ?? 0)}px`;
    console.log(line);
    if (r.page > 0 || r.inner > 0 || r.off > 0) problems.push(line);
    if (r.small.length) {
      console.log(`  small targets: ${r.small.join(", ")}`);
      problems.push(`${tag} ${label} small targets: ${r.small.join(", ")}`);
    }
  };

  await page.locator('input[type="file"]').first().setInputFiles("e2e/fixtures/Guitar practice.wav");
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  await shot("1-first-open");
  await audit("first open");

  await dialog.getByRole("button", { name: /^Band/ }).click();
  await dialog.getByRole("button", { name: /Customize stems/ }).click();
  await shot("2-customize");
  await audit("customize");

  const split = dialog.getByRole("button", { name: /Split guitar/ });
  await split.scrollIntoViewIfNeeded();
  await split.click();
  if (kind === "phone") {
    await page.locator(".pk-sheet").waitFor();
    await shot("3-split-sheet");
    await audit("split sheet");
    await page.locator(".pk-sheet").getByRole("button", { name: /lead \+ rhythm/ }).click();
  } else {
    await shot("3-split-menu");
    await page.getByRole("menuitem", { name: /lead \+ rhythm/ }).click();
  }
  await page.mouse.move(1, 1);
  await dialog.getByRole("button", { name: /Restore full guitar/ }).scrollIntoViewIfNeeded();
  await shot("4-split-done");
  await audit("split done");
  await dialog.getByRole("button", { name: /Replace with acoustic/ }).click();
  await shot("5-replaced");
  await audit("replaced");

  if (errors.length) problems.push(`${tag} page errors: ${errors.join("; ")}`);
  await ctx.close();
}
await browser.close();
console.log(problems.length ? "\nPROBLEMS:\n" + problems.join("\n") : "\nno problems");
