// Throwaway responsive check for the sign-in screens (Agent A). Needs the mock
// dev server: `VITE_MOCK=1 pnpm dev --port 5191`. Run: `node e2e/auth-responsive.mjs [outDir]`.
// Captures sign-in (paused + playing), check email and wrong code at every
// responsive size, reports horizontal overflow and touch targets < 44 px.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5191";
const out = join(process.cwd(), process.argv[2] ?? "e2e/screenshots/auth-responsive");
await mkdir(out, { recursive: true });
const only = process.env.SIZES?.split(",");
const SIZES = [
  ["phone-360", 360, 780],
  ["phone-390", 390, 844],
  ["phone-430", 430, 932],
  ["tablet-768", 768, 1024],
  ["tablet-820", 820, 1180],
  ["land-1024", 1024, 768],
  ["land-1180", 1180, 820],
  ["desktop-1440", 1440, 900],
].filter(([n]) => !only || only.some((o) => n.startsWith(o)));

const browser = await chromium.launch(process.env.PW_BUNDLED ? {} : { channel: "chrome" });
const errors = [];
const problems = [];

async function fresh(w, h, touch) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: touch, isMobile: false });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.clock.install();
  await page.goto(`${BASE}/login`);
  await page.getByRole("heading", { name: /Hear every/ }).waitFor();
  await page.clock.runFor(2000);
  await page.waitForTimeout(Number(process.env.WAIT ?? 1500)); // CSS entrance runs on real time
  return { context, page };
}
const settle = async (page, ms = 400) => {
  await page.clock.runFor(ms);
  await page.waitForTimeout(ms);
};
async function audit(page, name, label, touch) {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (o > 0) problems.push(`${name} ${label}: horizontal overflow ${o}px`);
  if (!touch) return;
  const small = await page.evaluate(() =>
    [...document.querySelectorAll(".auth-page button, .auth-page a, .auth-page input")]
      .filter((el) => el.offsetParent !== null || el.getClientRects().length)
      .map((el) => {
        const r = el.getBoundingClientRect();
        // Inline text links extend their hit area with an absolutely positioned ::after.
        const a = getComputedStyle(el, "::after");
        const ext = a.content !== "none" && a.position === "absolute";
        const px = (v) => (ext ? -parseFloat(v) || 0 : 0);
        return {
          t: (el.getAttribute("aria-label") || el.textContent || el.id).trim().slice(0, 30),
          w: Math.round(r.width + px(a.left) + px(a.right)),
          h: Math.round(r.height + px(a.top) + px(a.bottom)),
        };
      })
      .filter((r) => r.w > 0 && (r.w < 44 || r.h < 44)),
  );
  for (const s of small) problems.push(`${name} ${label}: target ${s.w}×${s.h} "${s.t}"`);
}

for (const [name, w, h] of SIZES) {
  const touch = w < 1440;
  {
    const { context, page } = await fresh(w, h, touch);
    await page.screenshot({ path: join(out, `${name}-01-sign-in-paused.png`) });
    await audit(page, name, "sign-in", touch);
    if (w <= 1440) await page.screenshot({ path: join(out, `${name}-01-sign-in-full.png`), fullPage: true });
    // Play the vocals stem to 0:24, like the board.
    await page.getByRole("button", { name: "Play vocals stem" }).click();
    await settle(page, 100);
    await page.clock.runFor(24_000);
    await page.waitForTimeout(300);
    await page.screenshot({ path: join(out, `${name}-01-sign-in-playing.png`) });
    await page.getByLabel("Email address").fill("maya@studio.fm");
    await page.getByRole("button", { name: "Send code and sign-in link" }).click();
    await settle(page, 400);
    await page.clock.runFor(18_000);
    await page.locator("#sign-in-code").fill("481073");
    await settle(page, 100);
    await page.screenshot({ path: join(out, `${name}-01b-check-email-verifying.png`) });
    await audit(page, name, "check-email", touch);
    await context.close();
  }
  {
    const { context, page } = await fresh(w, h, touch);
    await page.getByLabel("Email address").fill("maya@studio.fm");
    await page.getByRole("button", { name: "Send code and sign-in link" }).click();
    await settle(page, 400);
    await page.clock.runFor(18_000);
    await page.locator("#sign-in-code").fill("481079");
    await settle(page, 1000);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(out, `${name}-01c-check-email-wrong-code.png`) });
    await audit(page, name, "wrong-code", touch);
    await context.close();
  }
}
await browser.close();
console.log(problems.length ? problems.join("\n") : "no overflow, no small targets");
console.log(errors.length ? `PAGE ERRORS:\n${errors.join("\n")}` : "no page errors");
