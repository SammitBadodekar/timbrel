// Throwaway responsive check for Agent B (shell + Library + Credits). Not a
// Playwright test (no .spec). Run against the mock dev server:
//   VITE_MOCK=1 pnpm dev --port 5192   then   node e2e/library-responsive.mjs
// Prints horizontal overflow and small touch targets per size.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const BASE = process.env.BASE || "http://localhost:5192";
const out = join(process.cwd(), process.env.OUT || "e2e/screenshots/library/responsive");
await mkdir(out, { recursive: true });

const minute = 60_000;
function song(i, title, artist, status, extra = {}) {
  return {
    id: `seed-${i}`,
    title,
    artist,
    durationSec: 200,
    status,
    createdAt: new Date(Date.UTC(2026, 10, 30) - i * 37 * minute).toISOString(),
    bpm: null,
    key: null,
    stems: [],
    job: null,
    ...extra,
  };
}
const job = (stage, progress, message, stems, status = "running", credits = 1) => ({
  id: `job-${Math.random()}`,
  status,
  stage,
  progress,
  message,
  stems,
  credits,
  createdAt: new Date().toISOString(),
});
const ready = (i, title, artist, stems, key, bpm, dur) =>
  song(i, title, artist, "ready", {
    stems: [...stems, "other"],
    key,
    bpm,
    durationSec: dur,
    job: job("uploading", 1, null, stems, "done"),
  });

const filler = [
  ["Redbone", "Childish Gambino", ["vocals", "drums", "bass", "guitar"], "D major", 81, 327],
  ["Superstar", "Carpenters", ["vocals", "piano", "strings"], "C minor", 72, 228],
  ["Take Five", "Dave Brubeck", ["piano", "drums", "bass"], "E♭ minor", 172, 324],
  ["Get Lucky", "Daft Punk", ["vocals", "guitar", "bass", "drums", "synth"], "F# minor", 116, 248],
  ["Smells Like Teen Spirit", "Nirvana", ["vocals", "guitar", "bass", "drums"], "F minor", 117, 301],
  ["Africa", "Toto", ["vocals", "drums", "piano", "synth", "bass"], "A major", 93, 295],
  ["Wonderwall", "Oasis", ["vocals", "acoustic-guitar", "drums", "bass"], "F# minor", 87, 258],
  ["September", "Earth, Wind & Fire", ["vocals", "drums", "bass", "guitar"], "A major", 126, 215],
  ["Stand By Me", "Ben E. King", ["vocals", "bass", "strings"], "A major", 118, 178],
  ["Purple Rain", "Prince", ["vocals", "guitar", "drums", "piano"], "B♭ major", 113, 521],
  ["Teardrop", "Massive Attack", ["vocals", "drums", "bass", "synth"], "A major", 77, 330],
  ["Gymnopédie No.1", "Erik Satie", ["piano"], "D major", 72, 205],
  ["Billie Jean", "Michael Jackson", ["vocals", "drums", "bass", "synth"], "F# minor", 117, 294],
  ["Feeling Good", "Nina Simone", ["vocals", "piano", "strings", "bass"], "G minor", 108, 175],
];

const songs = [
  song(0, "Yellow", "Coldplay", "processing", {
    job: job("separating", 0.57, "Splitting the drum kit", ["vocals", "drums", "bass", "guitar"]),
  }),
  song(1, "Bohemian Rhapsody", "Queen", "processing", {
    job: job("queued", 0, null, ["vocals", "piano", "drums", "bass", "guitar"]),
  }),
  ready(2, "Golden Hour", "JVKE", ["vocals", "drums", "bass", "lead-guitar", "rhythm-guitar", "piano"], "E♭ major", 94, 209),
  ready(3, "Hotel California", "Eagles", ["guitar", "vocals", "drums", "bass"], "B minor", 74, 390),
  ready(4, "Clair de Lune", "Debussy", ["piano"], "D♭ major", 66, 312),
  song(5, "Rehearsal take 3", null, "uploaded", { durationSec: 252 }),
  song(6, "Superstition", "Stevie Wonder", "failed", {
    job: job("separating", 0.4, "Separation timed out. Credits refunded.", ["vocals", "drums", "bass", "piano"], "error"),
  }),
  ready(7, "Blinding Lights", "The Weeknd", ["synth", "vocals", "drums", "bass"], "F minor", 171, 200),
  ready(8, "Dreams", "Fleetwood Mac", ["drums", "vocals", "bass"], "A minor", 120, 257),
  ...filler.map(([t, a, s, k, b, d], i) => ready(9 + i, t, a, s, k, b, d)),
  song(30, "Voice memo 0412", null, "uploaded", { durationSec: 94 }),
];

function seed(page, state) {
  return page.addInitScript((s) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("timbrel-mock-auth", "1");
    localStorage.setItem("timbrel-mock-v1", JSON.stringify(s));
  }, state);
}
const settle = (page) =>
  page.waitForFunction(() =>
    !document.getAnimations().some(
      (a) =>
        a.playState === "running" &&
        a.effect?.getComputedTiming().iterations !== Infinity,
    ),
  );

const state = { credits: 7, songs, projects: {}, ledger: [{ id: "g", delta: 12, reason: "grant", createdAt: new Date().toISOString() }], started: {} };
const SIZES = [
  ["phone-360", 360, 780, true],
  ["phone-390", 390, 844, true],
  ["phone-430", 430, 932, true],
  ["tablet-768", 768, 1024, true],
  ["tablet-820", 820, 1180, true],
  ["laptop-1024", 1024, 768, false],
  ["laptop-1180", 1180, 820, false],
  ["desktop-1440", 1440, 900, false],
];
const only = process.env.ONLY ? process.env.ONLY.split(",") : null;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const errors = [];
const report = [];
const overflow = (page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
// Visible interactive elements inside Agent B's surfaces under 44 px (touch sizes only).
const small = (page) =>
  page.evaluate(() => {
    const bad = [];
    const scope = document.querySelectorAll(
      ".tb-sidebar a, .tb-sidebar button, .lib-page a, .lib-page button, .lib-page input, .tb-dialog button, .payment-page a",
    );
    for (const el of scope) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // Card title links are tabindex -1; their ::after covers the whole card.
      if (el.matches(".lib-card-link, .sr-only")) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.opacity === "0") continue;
      // Hit area may be extended with ::after (inset < 0).
      const after = getComputedStyle(el, "::after");
      let w = r.width, h = r.height;
      if (after.content !== "none" && after.position === "absolute") {
        const t = parseFloat(after.top) || 0, b = parseFloat(after.bottom) || 0;
        const l = parseFloat(after.left) || 0, rr = parseFloat(after.right) || 0;
        h = Math.max(h, h - t - b);
        w = Math.max(w, w - l - rr);
      }
      if (h < 43.5 || w < 43.5)
        bad.push(`${el.className || el.tagName}:${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 24)} ${Math.round(w)}x${Math.round(h)}`);
    }
    return [...new Set(bad)];
  });

for (const [name, width, height, touch] of SIZES) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    colorScheme: "dark",
    hasTouch: touch,
    isMobile: touch && width < 700,
  });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => m.type() === "error" && errors.push(`${name}: ${m.text()}`));
  await seed(page, state);
  await page.goto(`${BASE}/`);
  await page.getByRole("heading", { name: "Library", exact: true }).waitFor();
  await page.locator(".lib-card").first().waitFor();
  await settle(page);
  await page.screenshot({ path: join(out, `${name}-library.png`) });
  if (width < 1000) await page.screenshot({ path: join(out, `${name}-library-full.png`), fullPage: true });
  const o1 = await overflow(page);
  const s1 = touch ? await small(page) : [];

  await page.getByRole("button", { name: /Top up credits/ }).click();
  await page.getByRole("dialog").waitFor();
  await settle(page);
  await page.waitForTimeout(150);
  await page.screenshot({ path: join(out, `${name}-credits-dialog.png`) });
  const o2 = await overflow(page);
  const s2 = touch ? await small(page) : [];
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });

  await page.goto(`${BASE}/credits`);
  await page.getByRole("heading", { name: "Credits" }).waitFor();
  await settle(page);
  await page.screenshot({ path: join(out, `${name}-credits-page.png`), fullPage: width < 1000 });
  const o3 = await overflow(page);

  await page.evaluate(() => sessionStorage.setItem("timbrel-checkout-balance", "2"));
  await page.goto(`${BASE}/credits/return`);
  await page.getByRole("heading", { name: /ready for the next song/ }).waitFor();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(out, `${name}-credits-return.png`) });
  const o4 = await overflow(page);
  const s4 = touch ? await small(page) : [];
  report.push({ name, overflow: [o1, o2, o3, o4], small: [...s1, ...s2, ...s4] });
  await ctx.close();
}
await browser.close();
for (const r of report)
  console.log(`${r.name}: overflow library/dialog/page/return = ${r.overflow.join("/")}${r.small.length ? `\n  small targets: ${r.small.join(" | ")}` : ""}`);
console.log(errors.length ? `ERRORS:\n${[...new Set(errors)].join("\n")}` : "no page errors");

// ---- Interactions: rail tooltip on focus, phone tab-bar menu, sheet drag.
if (!only || only.includes("interact")) {
  const b2 = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
  let ctx = await b2.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1, hasTouch: true });
  let page = await ctx.newPage();
  await seed(page, state);
  await page.goto(`${BASE}/`);
  await page.locator(".lib-card").first().waitFor();
  await page.locator(".tb-brand").focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(out, "tablet-820-rail-focus.png"), clip: { x: 0, y: 0, width: 300, height: 260 } });
  await ctx.close();

  ctx = await b2.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
  page = await ctx.newPage();
  await seed(page, state);
  await page.goto(`${BASE}/`);
  await page.locator(".lib-card").first().waitFor();
  await page.getByRole("button", { name: "Exports" }).click();
  await page.getByRole("menu").waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, "phone-390-exports-menu.png") });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menu").waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, "phone-390-account-menu.png") });
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "More for Golden Hour" }).click();
  await page.getByRole("menuitem", { name: "Delete song" }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, "phone-390-delete-sheet.png") });
  // Drag the handle down 160 px: the sheet should dismiss.
  const h = await page.locator(".tb-sheet-handle").boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2 + i * 20);
  await page.screenshot({ path: join(out, "phone-390-sheet-dragging.png") });
  await page.mouse.up();
  await page.getByRole("dialog").waitFor({ state: "detached", timeout: 3000 });
  console.log("sheet drag-to-dismiss: ok");
  // Small drag springs back.
  await page.getByRole("button", { name: /Top up credits/ }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(400);
  const h2 = await page.locator(".tb-sheet-handle").boundingBox();
  await page.mouse.move(h2.x + 20, h2.y + 10);
  await page.mouse.down();
  await page.mouse.move(h2.x + 20, h2.y + 40, { steps: 10 });
  await page.waitForTimeout(300);
  await page.mouse.up();
  await page.waitForTimeout(300);
  console.log("sheet after small drag still open:", await page.getByRole("dialog").count() === 1);
  await ctx.close();
  await b2.close();
}
