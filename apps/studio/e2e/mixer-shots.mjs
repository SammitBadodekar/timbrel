// Agent D · Mixer: throwaway screenshot + behaviour check against board 04.
// Usage (from apps/studio, with `VITE_MOCK=1 pnpm dev --port 5184` running):
//   node e2e/mixer-shots.mjs
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const BASE = process.env.BASE || "http://localhost:5184";
const OUT = join(process.cwd(), "e2e/screenshots/mixer");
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

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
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
page.on("response", (r) => r.status() === 404 && errors.push(`404 ${r.url()}`));
const results = [];
const check = async (name, fn) => {
  try {
    await fn();
    results.push(`PASS ${name}`);
  } catch (e) {
    results.push(`FAIL ${name}: ${e.message.split("\n")[0]}`);
  }
};
const settle = () => page.waitForTimeout(700);
const shot = async (name) => {
  await settle();
  await page.screenshot({ path: join(OUT, name) });
};
const expectTrue = (v, msg) => {
  if (!v) throw new Error(msg);
};

await page.goto(`${BASE}/songs/night`);
const play = page.getByRole("button", { name: "Play", exact: true });
await play.waitFor({ timeout: 60_000 });
await page.waitForFunction(
  () => !document.querySelector(".mx-play")?.hasAttribute("disabled"),
  null,
  { timeout: 60_000 },
);

await check("top bar shows transposed key, tempo and meter", async () => {
  const key = await page.getByTestId("key").textContent();
  const tempo = await page.getByTestId("tempo").textContent();
  const flat = await page.getByTestId("key").locator('svg[aria-label="flat"]').count();
  expectTrue(key === "B\u00a0maj" && flat === 1, `key was ${JSON.stringify(key)} (flat glyphs: ${flat})`);
  expectTrue(tempo === "102 bpm", `tempo was ${tempo}`);
  expectTrue(await page.getByText("4/4").isVisible(), "meter missing");
});
await check("chords lane label shows transposition", async () => {
  expectTrue(await page.getByText("Chords · −2 st").isVisible(), "label missing");
});
await check("transport loop readout lives in the transport", async () => {
  const t = await page.getByRole("button", { name: "Loop", exact: true }).textContent();
  expectTrue(/Loop · bars 17–32/.test(t) && /Section B/.test(t), `loop read ${t}`);
});
await check("muted lane shows MUTED tag and dims to 25%", async () => {
  expectTrue(await page.locator(".mx-tag").first().isVisible(), "no tag");
  const o = await page.locator(".mx-wave").first().evaluate((el) => getComputedStyle(el).opacity);
  expectTrue(o === "0.25", `opacity ${o}`);
});

// Seek into the loop so the playhead/current chord show, as on the board.
await page.evaluate(() => {
  const ruler = document.querySelector(".mx-ruler .mx-track");
  const r = ruler.getBoundingClientRect();
  ruler.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: r.left + r.width * 0.42, clientY: r.top + 5, button: 0, pointerId: 1 }));
  ruler.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, clientX: r.left + r.width * 0.42, clientY: r.top + 5, button: 0, pointerId: 1 }));
});
await check("playhead and time follow the audio clock", async () => {
  await play.click();
  const t0 = Number(await page.locator("[data-playhead]").getAttribute("data-time"));
  await page.waitForTimeout(1200);
  const t1 = Number(await page.locator("[data-playhead]").getAttribute("data-time"));
  expectTrue(t1 > t0 + 0.5, `playhead ${t0} → ${t1}`);
  const time = await page.getByTestId("transport-time").textContent();
  expectTrue(/^\d:\d\d\.\d$/.test(time), `time ${time}`);
  const sub = await page.locator(".mx-time-sub").textContent();
  expectTrue(/bar \d+ · beat \d/.test(sub), `sub ${sub}`);
});
await shot("01-mixer-playing.png");
await page.getByRole("button", { name: "Pause", exact: true }).click();
await shot("02-mixer-paused.png");

await check("Fit loop zooms to the loop and labels chords", async () => {
  await page.getByRole("button", { name: "Fit loop" }).click();
  await page.waitForTimeout(600);
  const labels = await page.locator(".mx-chord-label").count();
  expectTrue(labels >= 8, `only ${labels} chord labels`);
});
await shot("03-mixer-fit-loop.png");
await page.getByRole("button", { name: "Fit song" }).click();

await check("loop handle moves by one bar from the keyboard", async () => {
  await page.getByRole("slider", { name: "Loop end" }).focus();
  await page.keyboard.press("ArrowRight");
  const t = await page.getByRole("button", { name: "Loop", exact: true }).textContent();
  expectTrue(/bars 17–33/.test(t), `loop read ${t}`);
  await page.keyboard.press("ArrowLeft");
});
await check("solo toggles with the hue state", async () => {
  const solo = page.getByRole("button", { name: "Solo Drums", exact: true });
  await solo.click();
  expectTrue((await solo.getAttribute("aria-pressed")) === "true", "not pressed");
  await shot("04-mixer-solo.png");
  await solo.click();
});
await check("fader double-click resets to 0 dB", async () => {
  const fader = page.getByRole("slider", { name: "Bass volume" });
  await fader.dblclick();
  const v = await fader.getAttribute("aria-valuetext");
  expectTrue(v === "0.0 dB", `fader ${v}`);
});
await check("speed and pitch steppers", async () => {
  await page.getByRole("button", { name: "Faster" }).click();
  expectTrue((await page.getByTestId("speed").textContent()) === "90%", "speed");
  await page.getByRole("button", { name: "Up a semitone" }).click();
  expectTrue((await page.getByTestId("pitch").textContent()) === "−1 st", "pitch");
});
await check("keyboard shortcuts: Space, L, M", async () => {
  await page.locator(".mx-title h1").click();
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Pause", exact: true }).waitFor();
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  await page.keyboard.press("m");
  expectTrue((await page.getByRole("button", { name: "Metronome" }).getAttribute("aria-pressed")) === "true", "metronome");
  await page.keyboard.press("m");
  await page.keyboard.press("l");
  expectTrue((await page.getByRole("button", { name: "Loop", exact: true }).getAttribute("aria-pressed")) === "false", "loop off");
  await page.keyboard.press("l");
});
await check("count-in in bars, cancellable", async () => {
  await page.getByRole("button", { name: "More count-in bars" }).click();
  await play.click();
  await page.getByRole("button", { name: "Cancel count-in" }).click();
  await page.getByRole("button", { name: "Fewer count-in bars" }).click();
});
await check("lyrics drawer opens", async () => {
  await page.getByRole("button", { name: "Lyrics" }).click();
  await page.getByText("Find the part that moves you").waitFor();
  await shot("05-mixer-lyrics.png");
  await page.getByRole("button", { name: "Lyrics" }).click();
});
await check("export dialog opens and renders a WAV", async () => {
  await page.getByRole("button", { name: "Export stems" }).click();
  await shot("06-mixer-export.png");
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export WAV" }).click();
  const file = await dl;
  expectTrue(/\.wav$/.test(file.suggestedFilename()), file.suggestedFilename());
  await page.keyboard.press("Escape");
});
await check("pan + solo render into the WAV mixdown; original pack zips", async () => {
  await page.getByRole("button", { name: "Solo Lead guitar", exact: true }).click();
  await page.getByRole("slider", { name: "Lead guitar pan", exact: true }).focus();
  await page.keyboard.press("End");
  const v = await page.getByRole("slider", { name: "Lead guitar pan", exact: true }).inputValue();
  expectTrue(v === "1", `pan ${v}`);
  await page.getByRole("button", { name: "Export stems" }).click();
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export WAV" }).click();
  const bytes = await readFile(await (await dl).path());
  expectTrue(bytes.toString("ascii", 0, 4) === "RIFF", "not RIFF");
  let l = 0, r = 0;
  for (let o = 44; o + 6 <= bytes.length; o += 6 * 101) {
    l += Math.abs(bytes.readIntLE(o, 3));
    r += Math.abs(bytes.readIntLE(o + 3, 3));
  }
  expectTrue(r > l * 5, `L ${l} R ${r}`);
  const zipP = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download original stem pack" }).click();
  const zip = await readFile(await (await zipP).path());
  expectTrue(zip.toString("utf8").includes("Lead guitar.wav"), "zip missing stem");
  await page.getByRole("status").filter({ hasText: "Your export is ready." }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Solo Lead guitar", exact: true }).click();
});
await check("changes persist after reload", async () => {
  await page.waitForTimeout(1200);
  await page.reload();
  await page.getByRole("button", { name: "Play", exact: true }).waitFor();
  expectTrue((await page.getByTestId("pitch").textContent()) === "−1 st", "pitch lost");
});

try {
await page.goto(`${BASE}/songs/kit`);
await page.getByRole("button", { name: "Play", exact: true }).waitFor({ timeout: 60_000 });
await page.waitForFunction(() => !document.querySelector(".mx-play")?.hasAttribute("disabled"), null, { timeout: 60_000 });
await check("more than 7 lanes scroll with a visible affordance", async () => {
  expectTrue(await page.locator(".mx-more").isVisible(), "no affordance");
  const t = await page.locator(".mx-more").textContent();
  expectTrue(/more lanes/.test(t), t);
});
await shot("07-mixer-10-lanes.png");

await page.goto(`${BASE}/songs/demo`);
await page.getByRole("button", { name: "Play", exact: true }).waitFor({ timeout: 60_000 });
await page.waitForFunction(() => !document.querySelector(".mx-play")?.hasAttribute("disabled"), null, { timeout: 60_000 });
await shot("08-mixer-demo.png");
await page.setViewportSize({ width: 390, height: 844 });
await shot("09-mixer-mobile.png");
} catch (e) {
  results.push(`FAIL navigation: ${e.message.split("\n")[0]}`);
  await page.screenshot({ path: join(OUT, "zz-failure.png") });
}

console.log(results.join("\n"));
console.log(errors.length ? `PAGE ERRORS:\n${errors.join("\n")}` : "No page errors");
await browser.close();
process.exit(results.some((r) => r.startsWith("FAIL")) ? 1 : 0);
