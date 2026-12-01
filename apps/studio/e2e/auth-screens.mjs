// Throwaway visual check for the sign-in screens (Agent A). Needs the mock dev
// server: `VITE_MOCK=1 pnpm dev --port 5181`. Run: `node e2e/auth-screens.mjs`.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5181";
const out = join(process.cwd(), "e2e/screenshots/auth");
await mkdir(out, { recursive: true });
const browser = await chromium.launch(process.env.PW_BUNDLED ? {} : { channel: "chrome" });
const errors = [];

async function fresh({ reduced = false, viewport = { width: 1440, height: 900 } } = {}) {
  const context = await browser.newContext({
    viewport,
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  await page.clock.install();
  await page.goto(`${BASE}/login`);
  await page.getByRole("heading", { name: /Hear every/ }).waitFor();
  return { context, page };
}
const shot = (page, name) => page.screenshot({ path: join(out, name) });
const settle = async (page, ms = 400) => {
  await page.clock.runFor(ms);
  await page.waitForTimeout(ms);
};

// 01 · sign-in, paused, after the entrance (plus two mid-entrance frames).
{
  const { context, page } = await fresh();
  await page.waitForTimeout(250);
  await shot(page, "01-intro-250ms.png");
  await page.waitForTimeout(450);
  await shot(page, "01-intro-700ms.png");
  await page.waitForTimeout(1300);
  await shot(page, "01-sign-in-paused.png");
  // Playing vocals at 0:24, like the board.
  await page.getByRole("button", { name: "Play vocals stem" }).click();
  await settle(page, 100);
  await page.clock.runFor(24_000);
  await page.waitForTimeout(300);
  await shot(page, "01-sign-in.png");
  // Email focus + valid email enables the send button.
  await page.getByLabel("Email address").fill("maya@studio.fm");
  await settle(page, 200);
  await shot(page, "01-sign-in-email-valid.png");

  // 01b · check email, verifying.
  await page.getByRole("button", { name: "Send code and sign-in link" }).click();
  await settle(page, 400);
  await page.clock.runFor(18_000); // countdown → 0:42
  await page.locator("#sign-in-code").fill("481073");
  await settle(page, 100);
  await shot(page, "01b-check-email-verifying.png");
  await context.close();
}

// 01c · wrong code, plus the other failure states.
for (const [code, name] of [
  ["481079", "01c-check-email-wrong-code.png"],
  ["000000", "01d-check-email-expired.png"],
  ["999999", "01e-check-email-network.png"],
]) {
  const { context, page } = await fresh();
  await page.waitForTimeout(1300);
  await page.getByRole("button", { name: "Play vocals stem" }).click();
  await page.clock.runFor(24_000);
  await page.getByLabel("Email address").fill("maya@studio.fm");
  await page.getByRole("button", { name: "Send code and sign-in link" }).click();
  await settle(page, 400);
  await page.clock.runFor(18_000);
  await page.locator("#sign-in-code").fill(code);
  await settle(page, 1000);
  await page.waitForTimeout(500);
  const status = await page.locator("#code-status").innerText();
  const sel = await page.locator("#sign-in-code").evaluate((el) => [el.selectionStart, el.selectionEnd, document.activeElement === el]);
  console.log(name, JSON.stringify(status), "selection", sel);
  await shot(page, name);
  await context.close();
}

// Accepted → Library.
{
  const { context, page } = await fresh();
  await page.getByLabel("Email address").fill("maya@studio.fm");
  await page.getByRole("button", { name: "Send code and sign-in link" }).click();
  await settle(page, 400);
  await page.locator("#sign-in-code").fill("481073");
  await page.clock.runFor(1000); // mock verify takes 900 ms; spinner→check 250 ms
  await page.waitForTimeout(60);
  await shot(page, "01f-code-accepted.png");
  const focusBefore = await page.evaluate(() => document.activeElement?.id);
  console.log("accepted: focus", focusBefore);
  await settle(page, 800);
  await page.waitForURL((u) => u.pathname === "/", { timeout: 5000 });
  console.log("accepted → navigated to", new URL(page.url()).pathname);
  await context.close();
}

// Change email returns focus to the email field; reload skips the entrance.
{
  const { context, page } = await fresh();
  console.log("initial focus →", await page.evaluate(() => document.activeElement?.tagName));
  await page.getByLabel("Email address").fill("maya@studio.fm");
  await page.getByRole("button", { name: "Send code and sign-in link" }).click();
  await settle(page, 400);
  await page.getByRole("button", { name: "Change email" }).click();
  await settle(page, 400);
  console.log("after Change email focus →", await page.evaluate(() => document.activeElement?.id), "value", await page.getByLabel("Email address").inputValue());
  await page.reload();
  await page.getByRole("heading", { name: /Hear every/ }).waitFor();
  console.log("intro on reload →", await page.locator(".prism-stage.is-intro").count());
  await context.close();
}

// Paste + reduced motion + narrow viewport.
{
  const { context, page } = await fresh({ reduced: true });
  await page.getByLabel("Email address").fill("maya@studio.fm");
  await page.getByRole("button", { name: "Send code and sign-in link" }).click();
  await page.waitForTimeout(100);
  const focused = await page.evaluate(() => document.activeElement?.id);
  console.log("reduced motion: focus after send →", focused);
  await page.evaluate(async () => {
    const el = document.getElementById("sign-in-code");
    const dt = new DataTransfer();
    dt.setData("text/plain", "Your code: 481 079");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(100);
  console.log("pasted value →", await page.locator("#sign-in-code").inputValue());
  await context.close();
}
{
  const { context, page } = await fresh({ viewport: { width: 390, height: 844 } });
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, "01-sign-in-mobile.png"), fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log("mobile horizontal overflow px:", overflow);
  await context.close();
}

await browser.close();
console.log(errors.length ? `PAGE ERRORS:\n${errors.join("\n")}` : "no page errors");
