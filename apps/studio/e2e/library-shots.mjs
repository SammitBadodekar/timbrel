// Throwaway visual check for Agent B (shell + Library). Not a Playwright test
// file (no .spec), so `playwright test` ignores it. Run against the mock dev
// server:  VITE_MOCK=1 pnpm dev --port 5182   then   node e2e/library-shots.mjs
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const BASE = process.env.BASE || "http://localhost:5182";
const out = join(process.cwd(), "e2e/screenshots/library");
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

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const errors = [];
async function newPage(viewport = { width: 1440, height: 900 }, scheme = "dark") {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url()}`));
  return page;
}
const state = { credits: 7, songs, projects: {}, ledger: [{ id: "g", delta: 12, reason: "grant", createdAt: new Date().toISOString() }], started: {} };

// 1. Board match
let page = await newPage();
await seed(page, state);
await page.goto(`${BASE}/`);
await page.getByRole("heading", { name: "Library", exact: true }).waitFor();
await page.locator(".lib-card").first().waitFor();
await settle(page);
await page.screenshot({ path: join(out, "01-library.png") });

// 2. Hover a ready card (preview pill + open mixer)
await page.locator('.lib-card[data-song-id="seed-2"]').hover();
await page.waitForTimeout(250);
await page.screenshot({ path: join(out, "02-card-hover.png"), clip: { x: 232, y: 230, width: 1208, height: 600 } });

// 3. Filter: Ready (FLIP)
await page.getByRole("tab", { name: /Ready/ }).click();
await page.waitForTimeout(450);
await page.screenshot({ path: join(out, "03-filter-ready.png") });
await page.getByRole("tab", { name: /Failed/ }).click();
await page.waitForTimeout(450);
await page.screenshot({ path: join(out, "04-filter-failed.png") });
await page.getByRole("tab", { name: /^All/ }).click();
await page.waitForTimeout(450);

// 4. Search
await page.keyboard.press("Meta+k");
await page.keyboard.type("dre");
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, "05-search.png") });
await page.keyboard.press("Escape");

// 5. Credits dialog
await page.getByRole("button", { name: "Top up credits" }).click();
await page.getByRole("dialog").waitFor();
await settle(page);
await page.screenshot({ path: join(out, "06-credits-dialog.png") });
await page.keyboard.press("Escape");
await page.waitForTimeout(300);

// 6. Choose stems opens the picker over the Library
await page.locator('.lib-card[data-song-id="seed-5"]').getByRole("button", { name: "Choose stems" }).click();
await page.getByRole("dialog").waitFor();
await settle(page);
await page.screenshot({ path: join(out, "07-picker-over-library.png") });
await page.keyboard.press("Escape");
await page.waitForTimeout(300);

// 7. Credits page
await page.getByRole("link", { name: /credits/i }).first().click();
await page.getByRole("heading", { name: "Credits" }).waitFor();
await settle(page);
await page.screenshot({ path: join(out, "08-credits-page.png") });
await page.close();

// 8. Live job: lands in the grid (shared element) — mock advances over 6 s.
page = await newPage();
await page.addInitScript((s) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  const now = Date.now();
  s.songs[0].job.stage = "queued";
  s.songs[0].job.progress = 0;
  s.started = { [s.songs[0].id]: now };
  localStorage.setItem("timbrel-mock-auth", "1");
  localStorage.setItem("timbrel-mock-v1", JSON.stringify(s));
}, { ...state, songs: [songs[0], ...songs.slice(2, 9)] });
await page.goto(`${BASE}/`);
await page.locator(".lib-job").waitFor();
await page.waitForTimeout(2600);
await page.screenshot({ path: join(out, "09-job-running.png"), clip: { x: 232, y: 0, width: 1208, height: 320 } });
await page.locator(".lib-job").waitFor({ state: "detached", timeout: 15_000 });
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, "10-job-landed.png") });
const landed = await page.locator('.lib-grid [data-song-id="seed-0"]').count();
console.log("landed card in grid:", landed);
await page.close();

// 8b. Job lands while its slot is filtered out -> toast instead of a flight.
page = await newPage();
await page.addInitScript((s) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  s.songs[0].job.stage = "queued";
  s.songs[0].job.progress = 0;
  s.started = { [s.songs[0].id]: Date.now() };
  localStorage.setItem("timbrel-mock-auth", "1");
  localStorage.setItem("timbrel-mock-v1", JSON.stringify(s));
}, { ...state, songs: [songs[0], ...songs.slice(2, 9)] });
await page.goto(`${BASE}/`);
await page.locator(".lib-job").waitFor();
await page.getByRole("tab", { name: /Failed/ }).click();
await page.locator(".lib-toast").waitFor({ timeout: 15_000 });
await page.waitForTimeout(400);
await page.screenshot({ path: join(out, "10b-toast.png") });
await page.close();

// 9. Empty library
page = await newPage();
await seed(page, { ...state, songs: [] });
await page.goto(`${BASE}/`);
await page.locator(".lib-first").waitFor();
await settle(page);
await page.screenshot({ path: join(out, "11-empty.png") });
await page.close();

// 10. Mobile
page = await newPage({ width: 390, height: 844 });
await seed(page, state);
await page.goto(`${BASE}/`);
await page.locator(".lib-card").first().waitFor();
await settle(page);
await page.screenshot({ path: join(out, "12-mobile.png") });
await page.close();

// 11. Reduced motion
page = await newPage();
await page.emulateMedia({ reducedMotion: "reduce" });
await seed(page, state);
await page.goto(`${BASE}/`);
await page.locator(".lib-card").first().waitFor();
await page.screenshot({ path: join(out, "13-reduced-motion.png") });
await page.close();

await browser.close();
console.log(errors.length ? `ERRORS:\n${errors.join("\n")}` : "no page errors");
