/**
 * Dev-only harness: renders a brand Short from a folder of worker output
 * (result.json, peaks.json, analysis.json, <stem>.webm) with the same code
 * as the studio's "Export as Short". Driven by videos/shorts/cc/render.mjs.
 */
import "@fontsource-variable/inter-tight";
import "@fontsource/inter/400.css";
import "@fontsource/geist-mono/500.css";
import "../../src/assets/tokens.css";
import { StudioEngine } from "../../src/audio/StudioEngine";
import { encodeShort, planShort, type ShortStyle } from "../../src/lib/short";
import type { StemKind } from "@core/stems";

interface Opts {
  dir: string;
  title: string;
  artist: string;
  style: ShortStyle;
  durationSec: number;
  startSec?: number;
  muted?: StemKind[];
  hook?: string;
}

async function json(url: string) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

/** The window where the most stems play loudly, snapped to a beat. */
function busiest(
  peaks: Partial<Record<StemKind, number[]>>,
  duration: number,
  len: number,
  beats: number[],
) {
  const lists = Object.entries(peaks).filter(([k]) => k !== "other").map(([, p]) => p!);
  const n = lists[0]?.length ?? 0;
  if (!n || duration <= len) return 0;
  let best = 0,
    bestScore = -1;
  for (let s = 4; s + len <= duration - 2; s += 1) {
    const a = Math.floor((s / duration) * n),
      b = Math.floor(((s + len) / duration) * n);
    let score = 0;
    for (const p of lists) {
      let sum = 0;
      for (let i = a; i < b; i++) sum += p[i]!;
      score += Math.min(0.25, sum / (b - a));
    }
    if (score > bestScore) [best, bestScore] = [s, score];
  }
  const near = beats.reduce((m, t) => (Math.abs(t - best) < Math.abs(m - best) ? t : m), best);
  return Math.max(0, near);
}

async function renderShort(o: Opts) {
  const base = `/@fs${o.dir}`;
  const result = await json(`${base}/result.json`),
    peaks = (await json(`${base}/peaks.json`)).stems,
    analysis = await json(`${base}/analysis.json`).catch(() => ({ beatTimes: [] }));
  const bytes: Partial<Record<StemKind, ArrayBuffer>> = {};
  for (const k of result.stems as StemKind[])
    bytes[k] = await (await fetch(`${base}/${k}.webm`)).arrayBuffer();
  const engine = new StudioEngine();
  const kinds = await engine.loadStems(bytes, result.mixGain ?? 1);
  const durationSec = Math.min(o.durationSec, result.durationSec - 1);
  const startSec =
    o.startSec ?? busiest(peaks, result.durationSec, durationSec, analysis.beatTimes ?? []);
  const song = {
    title: o.title,
    artist: o.artist,
    durationSec: result.durationSec,
    peaks,
    cover: null,
    hook: o.hook,
  };
  const mixer = Object.fromEntries(
    kinds.map((k) => [k, { gain: 1, muted: !!o.muted?.includes(k), soloed: false }]),
  );
  const plan = planShort({ style: o.style, startSec, durationSec, kinds, song, mixer });
  const blob = await encodeShort({ engine, plan, song });
  engine.dispose();
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000)
    s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { b64: btoa(s), plan: { startSec, segments: plan.segments, lanes: plan.lanes } };
}

Object.assign(window, { renderShort, harnessReady: true });
