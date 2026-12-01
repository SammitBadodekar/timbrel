// Agent C · screenshots of sign-in (all states), the stem picker (collapsed +
// customize) and the mixer at 1440 and 390, for comparison against r13.
// Needs the mock dev server: `VITE_MOCK=1 pnpm dev --port 5191`.
// Run from apps/studio: `node e2e/impl-c-shots.mjs [outDir]`.
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";

const BASE = process.env.BASE ?? "http://localhost:5191";
const OUT = resolve(process.argv[2] ?? "../../design/review/impl/C");
const ONLY = process.env.ONLY ?? "auth,picker,mixer";
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch(process.env.PW_BUNDLED ? {} : { channel: "chrome" });
const errors = [];
const SIZES = [
  { tag: "1440", viewport: { width: 1440, height: 900 } },
  { tag: "390", viewport: { width: 390, height: 844 } },
];

async function open(viewport, init) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  if (init) await context.addInitScript(init.fn, init.arg);
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return { context, page };
}
const shot = (page, name, full = false) =>
  page.screenshot({ path: join(OUT, name), fullPage: full });

// --- Sign-in -----------------------------------------------------------------
async function auth({ tag, viewport }) {
  const go = async () => {
    const { context, page } = await open(viewport);
    await page.clock.install();
    await page.goto(`${BASE}/login`);
    await page.getByRole("heading", { name: /Hear every/ }).waitFor();
    await page.clock.runFor(2500);
    await page.waitForTimeout(1400); // the once-per-session entrance runs on real time
    return { context, page };
  };
  const settle = async (page, ms = 400) => {
    await page.clock.runFor(ms);
    await page.waitForTimeout(Math.min(ms, 500));
  };
  const toCode = async (page) => {
    await page.getByLabel("Email address").fill("maya@studio.fm");
    await page.getByRole("button", { name: /Send sign-in code|Send code and/ }).click();
    await settle(page, 600);
  };
  {
    const { context, page } = await go();
    await shot(page, `${tag}-01-sign-in-idle.png`, tag === "390");
    // Solo vocals, 14 s in (board 01).
    await page.getByRole("button", { name: /Solo vocals|Play vocals/ }).first().click();
    await settle(page, 100);
    await page.clock.runFor(14_000);
    await page.waitForTimeout(300);
    if (tag === "1440") await page.getByRole("button", { name: /piano/i }).first().hover();
    await shot(page, `${tag}-01-sign-in-soloing.png`, tag === "390");
    await toCode(page);
    await page.clock.runFor(18_000);
    await page.waitForTimeout(300);
    await shot(page, `${tag}-01b-check-email.png`, tag === "390");
    await page.clock.runFor(45_000);
    await page.waitForTimeout(300);
    await shot(page, `${tag}-01b2-resend-available.png`, tag === "390");
    await context.close();
  }
  for (const [code, name] of [
    ["482917", "01c-wrong-code"],
    ["000000", "01d-expired"],
    ["999999", "01e-network"],
  ]) {
    const { context, page } = await go();
    await toCode(page);
    await page.clock.runFor(11_000);
    await page.locator("#sign-in-code").fill(code);
    await settle(page, 1200);
    await page.waitForTimeout(400);
    await shot(page, `${tag}-${name}.png`, tag === "390");
    await context.close();
  }
}

// --- Picker ------------------------------------------------------------------
const signedIn = {
  fn: () => {
    if (sessionStorage.getItem("c-seeded")) return;
    sessionStorage.setItem("c-seeded", "1");
    localStorage.setItem("timbrel-mock-auth", "1");
  },
};
async function picker({ tag, viewport }) {
  const { context, page } = await open(viewport, signedIn);
  await page.goto(`${BASE}/`);
  await page.getByLabel("Upload audio file").setInputFiles("e2e/fixtures/Guitar practice.wav");
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(700);
  await shot(page, `${tag}-03-picker.png`);
  await page.getByRole("button", { name: /Customize stems/ }).click();
  await page.waitForTimeout(500);
  // Board 03b: lead + rhythm guitar, with Guitar options open.
  await page.getByRole("button", { name: "Guitar options" }).click();
  await page.getByRole("button", { name: /^Use lead \+ rhythm/ }).click();
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: "Guitar options" }).click();
  await page.waitForTimeout(400);
  await shot(page, `${tag}-03b-picker-customize.png`);
  await context.close();
}

// --- Mixer -------------------------------------------------------------------
const now = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
const mixerSeed = {
  credits: 7,
  songs: [
    {
      id: "golden",
      title: "Golden Hour",
      artist: "JVKE",
      durationSec: 96,
      status: "ready",
      createdAt: now,
      bpm: 120,
      key: "C major",
      stems: ["vocals", "drums", "bass", "lead-guitar", "rhythm-guitar", "piano", "other"],
      job: null,
    },
  ],
  projects: {
    golden: {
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
async function mixer({ tag, viewport }) {
  const { context, page } = await open(viewport, {
    fn: (state) => {
      if (sessionStorage.getItem("c-mx")) return;
      sessionStorage.setItem("c-mx", "1");
      localStorage.setItem("timbrel-mock-auth", "1");
      localStorage.setItem("timbrel-mock-v1", JSON.stringify(state));
    },
    arg: mixerSeed,
  });
  await page.goto(`${BASE}/songs/golden`);
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  await page.waitForFunction(() => !document.querySelector(".mx-root[data-loading=true]"));
  // Park the playhead inside the loop, a little into its second bar (click the ruler).
  if (tag === "1440") {
    const box = await page.locator(".mx-ruler .mx-track").boundingBox();
    for (let i = 0; i < 20; i++) {
      await page.mouse.click(box.x + (box.width * 41.2) / 96, box.y + 6);
      await page.waitForTimeout(250);
      if ((await page.getByTestId("transport-time").textContent()) !== "0:00.0") break;
    }
  }
  await page.waitForTimeout(900);
  await shot(page, `${tag}-04-mixer.png`);
  if (tag === "1440") {
    await page.getByRole("slider", { name: "Loop end" }).hover();
    await page.waitForTimeout(400);
    await shot(page, `${tag}-04-mixer-loop-hint.png`);
    await page.locator(".mx-prev").hover();
    await page.waitForTimeout(700);
    await shot(page, `${tag}-04-mixer-back-tooltip.png`);
  }
  await context.close();
}

for (const size of SIZES) {
  if (ONLY.includes("auth")) await auth(size);
  if (ONLY.includes("picker")) await picker(size);
  if (ONLY.includes("mixer")) await mixer(size);
}
await browser.close();
console.log(errors.length ? `PAGE ERRORS:\n${[...new Set(errors)].join("\n")}` : "no page errors");
console.log("→", OUT);
