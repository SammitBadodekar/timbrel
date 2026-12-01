// Agent B visual check against design/review/r13 (02, 02s, 06, plan cards).
// Not a Playwright test. Run against the mock dev server:
//   VITE_MOCK=1 pnpm dev --port 5207   then   BASE=http://localhost:5207 node e2e/r13-library-shots.mjs
// Writes PNGs to design/review/impl/B/ (or OUT=…).
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const BASE = process.env.BASE || "http://localhost:5207";
const out = process.env.OUT || join(process.cwd(), "../../design/review/impl/B");
await mkdir(out, { recursive: true });

// Real artwork: the Pen file's generated photos, squared and shrunk.
const art = {};
for (const [name, file] of Object.entries({
  clav: "generated-1.png",
  pink: "generated-10.png",
  ocean: "generated-2.png",
  piano: "generated-3.png",
  neon: "generated-4.png",
  desert: "generated-5.png",
  stars: "generated-6.png",
  stage: "generated-7.png",
  triangle: "generated-8.png",
  static: "generated-9.png",
  singer: "generated.png",
})) {
  const buf = await sharp(await readFile(join(process.cwd(), "../../design", file)))
    .resize(320, 320, { fit: "cover" })
    .jpeg({ quality: 72 })
    .toBuffer();
  art[name] = `data:image/jpeg;base64,${buf.toString("base64")}`;
}

const minute = 60_000;
const job = (stage, progress, message, stems, status = "running", credits = 1) => ({
  id: `job-${stage}-${progress}`,
  status,
  stage,
  progress,
  message,
  stems,
  credits,
  createdAt: new Date().toISOString(),
});
let n = 0;
function song(title, artist, status, extra = {}) {
  const i = n++;
  return {
    id: `r13-${i}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    title,
    artist,
    durationSec: 200,
    status,
    createdAt: new Date(Date.UTC(2026, 10, 30) - i * 37 * minute).toISOString(),
    bpm: null,
    key: null,
    stems: [],
    job: null,
    artworkUrl: null,
    stemEnergy: null,
    ...extra,
  };
}
const ready = (title, artist, stems, key, bpm, dur, extra = {}) =>
  song(title, artist, "ready", {
    stems,
    key,
    bpm,
    durationSec: dur,
    job: job("uploading", 1, null, stems.filter((s) => s !== "other"), "done"),
    ...extra,
  });

function library(loud = false) {
  n = 0;
  return [
    song("Yellow", "Coldplay", "processing", {
      artworkUrl: art.stars,
      job: job("separating", 0.57, "Splitting the drum kit", ["vocals", "drums", "bass", "guitar"]),
    }),
    song("Bohemian Rhapsody", "Queen", "processing", {
      artworkUrl: art.stage,
      job: job("queued", 0, null, ["vocals", "piano", "drums", "bass", "guitar"]),
    }),
    ready("Golden Hour", "JVKE", ["vocals", "drums", "bass", "lead-guitar", "rhythm-guitar", "piano", "other"], "E♭ major", 94, 209, { artworkUrl: art.piano }),
    ready("Hotel California", "Eagles", ["vocals", "drums", "bass", "lead-guitar", "rhythm-guitar"], "B minor", 74, 390, { artworkUrl: loud ? art.pink : art.desert }),
    ready("Clair de Lune", "Debussy", ["piano", "strings"], "D♭ major", 66, 312, { stemEnergy: { piano: 0.62, strings: 0.38 } }),
    song("Superstition", "Stevie Wonder", "failed", {
      artworkUrl: art.clav,
      job: job("separating", 0.4, "Separation timed out.", ["vocals", "drums", "bass", "piano"], "error"),
    }),
    song("Rehearsal take 3", null, "uploaded", { durationSec: 252 }),
    ready("Blinding Lights", "The Weeknd", ["vocals", "drums", "bass", "synth", "other"], "F minor", 171, 200, { artworkUrl: art.neon }),
    ready("Dreams", "Fleetwood Mac", ["vocals", "drums", "bass", "guitar", "other"], "A minor", 120, 257, { stemEnergy: { vocals: 0.3, drums: 0.25, bass: 0.18, guitar: 0.17, other: 0.1 } }),
    ready("Riptide", "Vance Joy", ["vocals", "drums", "bass", "guitar"], "C♯ minor", 102, 204, { artworkUrl: loud ? art.triangle : art.ocean }),
    ready("Bass idea 0412", "Voice memo", ["drums", "bass", "other"], "G minor", 88, 72, { stemEnergy: { drums: 0.45, bass: 0.45, other: 0.1 } }),
    ready("Creep", "Radiohead", ["vocals", "drums", "bass", "lead-guitar", "rhythm-guitar", "piano"], "G major", 92, 236, { artworkUrl: loud ? art.static : art.singer }),
    ready("So What", "Miles Davis", ["drums", "bass", "piano", "other"], "D dorian", 136, 562),
    ready("Teardrop", "Massive Attack", ["vocals", "drums", "bass", "synth", "strings"], "A major", 77, 330),
    ready("Redbone", "Childish Gambino", ["vocals", "drums", "bass", "guitar", "other"], "D major", 81, 327),
    ready("Superstar", "Carpenters", ["vocals", "piano", "strings", "other"], "C minor", 72, 228),
    ready("Take Five", "Dave Brubeck", ["piano", "drums", "bass"], "E♭ minor", 172, 324),
    ready("Get Lucky", "Daft Punk", ["vocals", "guitar", "bass", "drums", "synth", "other"], "F♯ minor", 116, 248),
    ready("Africa", "Toto", ["vocals", "drums", "piano", "synth", "bass"], "A major", 93, 295),
    ready("Wonderwall", "Oasis", ["vocals", "acoustic-guitar", "drums", "bass", "other"], "F♯ minor", 87, 258),
    ready("September", "Earth, Wind & Fire", ["vocals", "drums", "bass", "guitar", "other"], "A major", 126, 215),
    ready("Stand By Me", "Ben E. King", ["vocals", "bass", "strings"], "A major", 118, 178),
    ready("Purple Rain", "Prince", ["vocals", "guitar", "drums", "piano", "other"], "B♭ major", 113, 521),
    song("Voice memo 0413", null, "uploaded", { durationSec: 94 }),
  ];
}

const pro = (extra = {}) => ({
  tier: "pro",
  period: "yearly",
  status: "active",
  startedAt: "2026-01-01T09:00:00.000Z",
  used: 56,
  freeSongUsed: true,
  ...extra,
});
const free = (used) => ({
  tier: "free",
  period: null,
  status: null,
  startedAt: null,
  used: 0,
  freeSongUsed: used,
});

// ONLY=library,plans,paywall,outcomes,exhausted,reduced runs a subset.
const want = (k) => !process.env.ONLY || process.env.ONLY.split(",").includes(k);
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const errors = [];
async function open(state, viewport = { width: 1440, height: 900 }, init = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, colorScheme: "dark" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(
    ([s, extra]) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      localStorage.setItem("timbrel-mock-auth", "1");
      localStorage.setItem("timbrel-mock-v1", JSON.stringify(s));
      for (const [k, v] of Object.entries(extra)) localStorage.setItem(k, v);
    },
    [state, init],
  );
  // Freeze in-flight jobs where they are for stable shots.
  await page.goto(`${BASE}/`);
  await page.getByRole("heading", { name: "Library", exact: true }).waitFor();
  return page;
}
const settle = (page) =>
  page
    .waitForFunction(
      () =>
        !document.getAnimations().some(
          (a) => a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity,
        ),
      null,
      { timeout: 5000 },
    )
    .catch(() => {});
const base = (songs, plan) => ({ plan, songs, projects: {}, started: {}, checkout: null });
const shot = async (page, name, opts = {}) => {
  await settle(page);
  await page.screenshot({ path: join(out, name), ...opts });
};

// 02 · Library (Pro, plenty left)
if (want("library")) for (const [w, h, tag] of [
  [1440, 900, "1440"],
  [390, 844, "390"],
]) {
  let page = await open(base(library(), pro()), { width: w, height: h });
  await page.locator(".lib-card").first().waitFor();
  await page.waitForTimeout(900);
  await shot(page, `02-library-${tag}.png`);
  if (w === 1440) {
    await page.locator(".lib-card", { hasText: "Golden Hour" }).hover();
    await page.waitForTimeout(250);
    await shot(page, `02-library-hover-${tag}.png`, { clip: { x: 232, y: 300, width: 1208, height: 320 } });
  } else {
    await page.evaluate(() => window.scrollTo(0, 520));
    await page.waitForTimeout(300);
    await shot(page, `02-library-scrolled-${tag}.png`);
  }
  await page.context().close();
  // 02s · loud real covers
  page = await open(base(library(true), pro()), { width: w, height: h });
  await page.locator(".lib-card").first().waitFor();
  await page.waitForTimeout(900);
  await shot(page, `02s-library-loud-${tag}.png`);
  await page.context().close();
}

// Plan card states (sidebar at 1440, top bar at 390).
const plans = {
  "free-available": free(false),
  "free-used": free(true),
  "pro-plenty": pro(),
  "pro-low": pro({ used: 130 }),
  "pro-out": pro({ used: 150 }),
  "pro-canceling": pro({ status: "canceling" }),
  "pro-past-due": pro({ status: "past_due" }),
  "pro-monthly": pro({ period: "monthly" }),
};
if (want("plans")) for (const [name, plan] of Object.entries(plans)) {
  let page = await open(base(library().slice(2, 6), plan));
  await page.locator(".tb-plan:not([data-loading])").waitFor();
  await page.waitForTimeout(450);
  await shot(page, `plan-${name}-1440.png`, { clip: { x: 0, y: 700, width: 232, height: 200 } });
  await page.context().close();
  page = await open(base(library().slice(2, 6), plan), { width: 390, height: 844 });
  await page.locator(".tb-plan:not([data-loading])").waitFor();
  await page.waitForTimeout(450);
  await shot(page, `plan-${name}-390.png`, { clip: { x: 0, y: 0, width: 390, height: 72 } });
  await page.context().close();
}

// 06 · Paywall from Separate (free song used): Choose stems → Separate → 402.
const payState = () => {
  n = 0;
  const all = library();
  return base([all.find((s) => s.title === "Golden Hour"), all.find((s) => s.title === "Rehearsal take 3")], free(true));
};
if (want("paywall")) for (const [w, h, tag] of [
  [1440, 900, "1440"],
  [390, 844, "390"],
]) {
  const page = await open(payState(), { width: w, height: h });
  await page.locator(".lib-card", { hasText: "Rehearsal take 3" }).getByRole("button", { name: "Choose stems" }).click();
  await page.getByRole("dialog").first().waitFor();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /^Separate/ }).last().click();
  await page.locator(".bw-dialog").waitFor();
  await page.waitForTimeout(600);
  await shot(page, `06-paywall-${tag}.png`);
  if (w === 1440) {
    await page.locator(".bw-solo", { hasText: "Piano" }).click();
    await page.waitForTimeout(1500);
    await page.locator(".bw-play").click();
    await shot(page, `06-paywall-solo-${tag}.png`);
    await page.getByRole("radio", { name: /Monthly/ }).click();
    await page.waitForTimeout(400);
    await shot(page, `06-paywall-monthly-${tag}.png`);
  }
  await page.context().close();
}

// Checkout outcomes (05 · Billing): canceled, failed, confirmed.
if (want("outcomes")) for (const outcome of ["cancel", "fail", "success"]) {
  const page = await open(payState(), { width: 1440, height: 900 }, { "timbrel-mock-checkout": outcome });
  await page.locator(".lib-card", { hasText: "Rehearsal take 3" }).getByRole("button", { name: "Choose stems" }).click();
  await page.getByRole("dialog").first().waitFor();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /^Separate/ }).last().click();
  await page.locator(".bw-dialog").waitFor();
  await page.waitForTimeout(400);
  await page.locator(".bw-cta").click();
  await page.waitForURL(/\/$/);
  if (outcome === "success") {
    await page.locator(".bw-cta-done").waitFor({ timeout: 10_000 });
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(out, `05-billing-confirmed-1440.png`) });
    await page.locator(".bw-dialog").waitFor({ state: "detached" });
    await page.waitForTimeout(500);
    await shot(page, `05-billing-after-confirm-1440.png`);
  } else {
    await page.locator(".bw-outcome").waitFor();
    await shot(page, `05-billing-${outcome === "cancel" ? "canceled" : "failed"}-1440.png`);
  }
  await page.context().close();
}

// Allowance exhausted (Pro, out for the month) from Separate.
if (want("exhausted")) {
  const state = payState();
  state.plan = pro({ used: 150 });
  const page = await open(state, { width: 1440, height: 900 });
  await page.locator(".lib-card", { hasText: "Rehearsal take 3" }).getByRole("button", { name: "Choose stems" }).click();
  await page.getByRole("dialog").first().waitFor();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /^Separate/ }).last().click();
  await page.locator(".bw-dialog").waitFor();
  await page.waitForTimeout(400);
  await shot(page, `06-allowance-exhausted-1440.png`);
  await page.context().close();
}

// Overflow audit with the full dataset + paywall at phone / tablet / laptop.
if (want("audit")) {
  for (const [w, h] of [
    [390, 844],
    [820, 1180],
    [1024, 768],
    [1280, 800],
  ]) {
    const page = await open(base(library(true), free(true)), { width: w, height: h });
    await page.locator(".lib-card").first().waitFor();
    await page.waitForTimeout(600);
    const over = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const lib = await over();
    if (w !== 390) await page.screenshot({ path: join(out, `audit-library-${w}.png`) });
    await page.locator(".tb-plan").getByRole("button", { name: /Upgrade/ }).first().click();
    await page.locator(".bw-dialog").waitFor();
    await page.waitForTimeout(500);
    const dialog = await page.evaluate(() => {
      const d = document.querySelector(".bw-dialog");
      return d ? Math.max(0, d.scrollWidth - d.clientWidth) : -1;
    });
    if (w !== 390) await page.screenshot({ path: join(out, `audit-paywall-${w}.png`) });
    console.log(`${w}px library overflow ${lib}px · paywall inner overflow ${dialog}px · page ${await over()}px`);
    await page.context().close();
  }
}

// Reduced motion sanity: the Library renders without running animations.
if (want("reduced")) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.addInitScript((s) => {
    localStorage.setItem("timbrel-mock-auth", "1");
    localStorage.setItem("timbrel-mock-v1", JSON.stringify(s));
  }, base(library(), pro()));
  await page.goto(`${BASE}/`);
  await page.locator(".lib-card").first().waitFor();
  const running = await page.evaluate(
    () => document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity).length,
  );
  console.log("reduced-motion running finite animations:", running);
  await ctx.close();
}

await browser.close();
console.log(errors.length ? `PAGE ERRORS:\n${errors.join("\n")}` : "no page errors");
console.log("wrote", out);
