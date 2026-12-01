// Agent D · Mixer responsive pass: screenshots + overflow/clipping audit at
// every listed size. Usage (from apps/studio, with
// `VITE_MOCK=1 pnpm dev --port 5194` running):
//   BASE=http://127.0.0.1:5194 node e2e/mixer-responsive.mjs
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const BASE = process.env.BASE || "http://127.0.0.1:5194";
const OUT = join(process.cwd(), "e2e/screenshots/mixer-responsive");
await mkdir(OUT, { recursive: true });

const now = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
const song = (id, title, durationSec, stems) => ({
  id,
  title,
  artist: "Timbrel Sessions",
  durationSec,
  status: "ready",
  createdAt: now,
  bpm: 120,
  key: "C major",
  stems,
  job: null,
});
const seed = {
  credits: 7,
  songs: [
    song("long", "Long Practice", 120, ["vocals", "drums", "bass", "guitar", "piano", "other"]),
    song("demo", "A little room to play", 24, ["vocals", "drums", "bass", "guitar", "piano", "other"]),
    song("night", "Night Drive", 96, [
      "vocals",
      "drums",
      "bass",
      "lead-guitar",
      "rhythm-guitar",
      "piano",
      "other",
    ]),
    song("kit", "Kit Study", 40, [
      "vocals",
      "kick",
      "snare",
      "toms",
      "hh",
      "cymbals",
      "bass",
      "guitar",
      "piano",
      "other",
    ]),
  ],
  projects: {
    night: {
      mixer: {
        vocals: { gain: 0.84, muted: true, soloed: false, pan: 0 },
        drums: { gain: 0.69, muted: false, soloed: false, pan: 0 },
        bass: { gain: 0.5, muted: false, soloed: false, pan: 0 },
        "lead-guitar": { gain: 0.91, muted: false, soloed: false, pan: -0.2 },
        "rhythm-guitar": { gain: 0.42, muted: false, soloed: false, pan: 0.3 },
        piano: { gain: 0.88, muted: false, soloed: false, pan: 0 },
        other: { gain: 0.35, muted: false, soloed: false, pan: 0 },
      },
      tempoKey: { tempoRatio: 0.85, semitones: -2 },
      loops: [{ id: "section-1", startSec: 32, endSec: 64, enabled: true }],
      beatGridOffsetSec: 0,
    },
  },
  started: {},
  ledger: [],
};


const SIZES = [
  ["phone-360", 360, 780],
  ["phone-390", 390, 844],
  ["phone-430", 430, 932],
  ["landscape-844", 844, 390],
  ["tablet-768", 768, 1024],
  ["tablet-820", 820, 1180],
  ["laptop-1024", 1024, 768],
  ["laptop-1180", 1180, 820],
  ["desktop-1440", 1440, 900],
];
const only = process.env.ONLY?.split(",");
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const problems = [];
const log = [];

/** Horizontal page scroll + anything in the mixer chrome cut off at the edges. */
async function audit(page, label) {
  const r = await page.evaluate(() => {
    const out = [];
    const W = window.innerWidth;
    const page = document.documentElement.scrollWidth - W;
    if (page > 0) out.push(`page scroll ${page}px`);
    for (const sel of [".mx-top", ".mx-transport", ".mx-t-main", ".mx-t-row2", ".mx-t-practice", ".mx-strip", ".mx-sheet", ".mx-menu", ".mx-export"]) {
      document.querySelectorAll(sel).forEach((el) => {
        const cs = getComputedStyle(el);
        if (cs.display === "contents") return;
        if (el.scrollWidth > el.clientWidth + 1) out.push(`${sel} overflows by ${el.scrollWidth - el.clientWidth}px`);
        el.querySelectorAll("*").forEach((c) => {
          if (c.closest(".mx-chips") && sel === ".mx-top") return; // scroll row
          const b = c.getBoundingClientRect();
          if (!b.width || !b.height || c.closest("[inert]")) return;
          if (getComputedStyle(c).visibility === "hidden") return;
          if (b.right > W + 0.5 || b.left < -0.5)
            out.push(`${sel} > ${c.tagName.toLowerCase()}.${[...c.classList].join(".")} off-screen (${Math.round(b.left)}–${Math.round(b.right)} of ${W})`);
        });
      });
    }
    return [...new Set(out)];
  });
  r.forEach((p) => problems.push(`${label}: ${p}`));
}
/** Interactive controls smaller than 44 px on touch layouts (incl. hit-area pseudo-elements). */
async function targets(page, label) {
  const small = await page.evaluate(() => {
    const out = [];
    const sel = ".mx-root button, .mx-root a, .mx-root input, .mx-root [role=slider], .mx-sheet button, .mx-sheet input, .mx-menu [role^=menuitem]";
    document.querySelectorAll(sel).forEach((el) => {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height || el.closest("[inert]")) return;
      if (el.closest(".mx-track") || el.closest(".mx-lane-wave") || el.matches(".mx-chord,.mx-section")) return;
      let w = b.width, h = b.height;
      for (const pseudo of ["::before", "::after"]) {
        const cs = getComputedStyle(el, pseudo);
        if (cs.content === "none" || cs.position !== "absolute") continue;
        const px = (v) => (v.endsWith("px") ? parseFloat(v) : 0);
        w = Math.max(w, b.width - px(cs.left) - px(cs.right));
        h = Math.max(h, b.height - px(cs.top) - px(cs.bottom));
      }
      if (Math.round(w) < 44 || Math.round(h) < 44) out.push(`${el.getAttribute("aria-label") || el.textContent.trim().slice(0, 20) || el.className} ${Math.round(w)}×${Math.round(h)}`);
    });
    return out;
  });
  if (small.length) log.push(`${label} targets < 44px: ${small.join("; ")}`);
}

for (const [name, w, h] of SIZES) {
  if (only && !only.some((o) => name.startsWith(o))) continue;
  const touch = w < 1241;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: touch });
  await ctx.addInitScript((state) => {
    if (!sessionStorage.getItem("mx-seeded")) {
      localStorage.setItem("timbrel-mock-auth", "1");
      localStorage.setItem("timbrel-mock-v1", JSON.stringify(state));
      sessionStorage.setItem("mx-seeded", "1");
    }
  }, seed);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const open = async (id) => {
    await page.goto(`${BASE}/songs/${id}`);
    await page.getByRole("button", { name: "Play", exact: true }).waitFor({ timeout: 60_000 });
    await page.waitForFunction(() => !document.querySelector(".mx-play")?.hasAttribute("disabled"), null, { timeout: 60_000 });
    await page.waitForTimeout(900);
  };
  const shot = async (file) => {
    await page.waitForTimeout(450);
    await page.screenshot({ path: join(OUT, `${name}-${file}.png`) });
  };
  const layout = () => page.locator(".mx-root").getAttribute("data-layout");

  // Song with a loop (Night Drive, 7 lanes, transposed, slowed).
  await open("night");
  const L = await layout();
  // Seek into the loop (tap its section) so the current/next chords are in view.
  const sectionB = page.getByRole("button", { name: "Loop section B", exact: true });
  if (await sectionB.isVisible()) await sectionB.click();
  log.push(`${name}: layout=${L}`);
  await shot("1-mixer");
  await audit(page, `${name} mixer`);
  if (touch) await targets(page, `${name} mixer`);
  const view = await page.evaluate(() => {
    const t = [...document.querySelectorAll(".mx-ruler .mx-tick-label")].map((e) => e.textContent);
    return { firstBar: t[0], lastBar: t.at(-1), mode: document.querySelector(".mx-root")?.dataset.layout };
  });
  log.push(`${name}: ruler bars ${view.firstBar}…${view.lastBar}`);

  if (L === "phone" || L === "landscape" || L === "compact") {
    // Lane sheet from the lane name.
    await page.locator(".mx-strip-name.is-button").first().click();
    await page.getByRole("dialog").waitFor();
    await shot("2-lane-sheet");
    await audit(page, `${name} lane sheet`);
    await targets(page, `${name} lane sheet`);
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    // ⋯ menu
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menu").waitFor();
    await shot("3-menu");
    await audit(page, `${name} menu`);
    await page.keyboard.press("Escape");
    await page.getByRole("menu").waitFor({ state: "detached" });
  }
  if (L === "phone" || L === "landscape") {
    await page.locator(".mx-practice-btn").click();
    await page.getByRole("dialog").waitFor();
    await shot("4-practice-sheet");
    await audit(page, `${name} practice sheet`);
    await targets(page, `${name} practice sheet`);
    await page.getByRole("button", { name: "Faster" }).click();
    const speed = await page.getByTestId("speed").textContent();
    if (speed !== "90%") problems.push(`${name}: Faster in practice sheet gave ${speed}`);
    await page.getByRole("button", { name: "Slower" }).click();
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    // Export as a bottom sheet (phone) — opened from the ⋯ menu.
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Export stems" }).click();
    await page.getByRole("dialog").waitFor();
    await shot("5-export");
    await audit(page, `${name} export`);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    // Song without a loop opens on ~16 bars; drag pans the window.
    await open("long");
    await shot("6-no-loop-16-bars");
    const before = await page.locator(".mx-ruler .mx-tick-label").first().textContent();
    const wave = page.locator(".mx-lane-wave").first();
    const b = await wave.boundingBox();
    const t0 = await page.locator("[data-playhead]").getAttribute("data-time");
    await page.mouse.move(b.x + b.width * 0.8, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2, { steps: 6 });
    await page.mouse.move(b.x + b.width * 0.2, b.y + b.height / 2, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await page.locator(".mx-ruler .mx-tick-label").first().textContent();
    const t1 = await page.locator("[data-playhead]").getAttribute("data-time");
    if (before === after) problems.push(`${name}: drag-pan did not move the window (first bar ${before})`);
    if (t0 !== t1) problems.push(`${name}: drag-pan also seeked (${t0} → ${t1})`);
    log.push(`${name}: pan moved first bar ${before} → ${after}`);
    await shot("7-panned");
  }
  if (errors.length) problems.push(`${name}: console errors: ${[...new Set(errors)].join(" | ")}`);
  await ctx.close();
}
await browser.close();
console.log(log.join("\n"));
console.log(problems.length ? `\nPROBLEMS (${problems.length}):\n` + problems.join("\n") : "\nNo overflow or clipping problems.");
