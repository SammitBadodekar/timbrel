/**
 * "Export as Short": a 9:16 MP4 of the user's song, made entirely in the
 * browser (no server cost). The engine renders the section's audio offline,
 * each frame is drawn on a canvas, and Mediabunny encodes both with WebCodecs.
 * Every video carries the Timbrel mark and URL, so each one users post is an
 * ad on their own account.
 */
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
} from "mediabunny";
import { STEM_LABELS, type StemKind } from "@core/stems";
import { MARKS } from "../components/brand/Logo";
import { stemColor } from "./stemColors";
import type { StudioEngine } from "../audio/StudioEngine";

export const SHORT_W = 1080;
export const SHORT_H = 1920;
export const SHORT_FPS = 30;
export const SHORT_URL = "timbrel.samz.in";
/** The most lanes a Short shows; quieter stems are left out. */
const MAX_LANES = 5;

export type ShortStyle = "apart" | "mix";

export interface ShortSegment {
  /** Seconds from the start of the clip. */
  from: number;
  to: number;
  active: StemKind[];
  label: string;
  /** Extra gain for a quiet solo, so it is as audible as the mix. */
  boost?: number;
}

export interface ShortPlan {
  startSec: number;
  durationSec: number;
  /** Lanes shown, loudest first then in mixer order. */
  lanes: StemKind[];
  segments: ShortSegment[];
  /** Per-stem gain in the mix (the mixer's faders). */
  gains: Partial<Record<StemKind, number>>;
}

export interface ShortSong {
  title: string;
  artist: string | null;
  durationSec: number;
  peaks: Partial<Record<StemKind, number[]>>;
  cover: ImageBitmap | null;
  /** Optional headline over the cover for the first seconds (brand posts). */
  hook?: string;
}

const label = (kind: StemKind) => STEM_LABELS[kind] ?? kind;

/** Mean peak of a stem over the section: how much it is actually playing. */
function energy(peaks: number[] | undefined, song: ShortSong, from: number, to: number) {
  if (!peaks?.length || !song.durationSec) return 0;
  const a = Math.floor((from / song.durationSec) * peaks.length),
    b = Math.max(a + 1, Math.ceil((to / song.durationSec) * peaks.length));
  let sum = 0;
  for (let i = a; i < b && i < peaks.length; i++) sum += peaks[i]!;
  return sum / (b - a);
}

/**
 * What plays when. "apart": the full song, then each of the loudest stems on
 * its own, then everything again. "mix": the mixer exactly as it is, so a
 * muted part becomes a play-along ("No bass · play along").
 */
export function planShort(opts: {
  style: ShortStyle;
  startSec: number;
  durationSec: number;
  kinds: StemKind[];
  song: ShortSong;
  mixer: Partial<Record<StemKind, { gain: number; muted: boolean; soloed: boolean }>>;
}): ShortPlan {
  const { style, startSec, durationSec, kinds, song, mixer } = opts;
  const end = startSec + durationSec;
  const levels = kinds
    .map((k) => ({ k, e: energy(song.peaks[k], song, startSec, end) }))
    .sort((a, b) => b.e - a.e);
  const level = (k: StemKind) => levels.find((x) => x.k === k)?.e ?? 0;
  const loud = levels.filter((x) => x.e > 0.02 || !song.peaks[x.k]).map((x) => x.k);
  const order = (list: StemKind[]) => kinds.filter((k) => list.includes(k));
  const gains: Partial<Record<StemKind, number>> = {};
  for (const k of kinds) gains[k] = mixer[k]?.gain ?? 1;

  if (style === "mix") {
    const anySolo = kinds.some((k) => mixer[k]?.soloed);
    const audible = kinds.filter(
      (k) => !mixer[k]?.muted && (!anySolo || mixer[k]?.soloed),
    );
    const silent = kinds.filter((k) => !audible.includes(k));
    if (!audible.length) throw new Error("Unmute at least one stem first.");
    const shownSilent = silent.filter((k) => loud.includes(k) || silent.length <= 2);
    const lanes = order(
      [...shownSilent.slice(0, 2), ...audible.filter((k) => loud.includes(k))].slice(
        0,
        MAX_LANES,
      ),
    );
    const name =
      silent.length === 0
        ? "Full song"
        : silent.length <= 2
          ? `No ${silent.map((k) => label(k).toLowerCase()).join(" or ")} · play along`
          : audible.length <= 2
            ? `${audible.map(label).join(" + ")} only`
            : "My mix";
    return {
      startSec,
      durationSec,
      lanes: lanes.length ? lanes : order(audible).slice(0, MAX_LANES),
      gains,
      segments: [{ from: 0, to: durationSec, active: audible, label: name }],
    };
  }

  // "Other" (the leftovers) makes a dull solo; use it only when it must.
  // A solo needs a stem that is clearly playing in this part (or no peaks).
  const strong = loud.filter(
      (k) => !song.peaks[k] || level(k) >= Math.max(0.035, level(loud[0]!) * 0.2),
    ),
    named = strong.filter((k) => k !== "other"),
    solos = (named.length >= 2 ? named : strong).slice(0, durationSec >= 25 ? 4 : 3);
  if (solos.length < 2) throw new Error("This part of the song has fewer than two stems playing. Pick another part.");
  const lanes = order(loud.slice(0, MAX_LANES));
  const intro = durationSec * 0.2,
    outro = durationSec * 0.15,
    each = (durationSec - intro - outro) / solos.length;
  const segments: ShortSegment[] = [
    { from: 0, to: intro, active: kinds, label: "Full song" },
  ];
  solos.forEach((k, i) =>
    segments.push({
      from: intro + i * each,
      to: intro + (i + 1) * each,
      active: [k],
      label: `${label(k)} only`,
      // Bring a quiet solo up towards the loudest stem's level, at most 4×.
      boost: song.peaks[k]
        ? Math.min(4, Math.max(1, (level(loud[0]!) * 0.7) / Math.max(level(k), 1e-3)))
        : 1,
    }),
  );
  segments.push({
    from: durationSec - outro,
    to: durationSec,
    active: kinds,
    label: "All together",
  });
  return { startSec, durationSec, lanes, gains, segments };
}

export function segmentAt(plan: ShortPlan, t: number): ShortSegment {
  return (
    plan.segments.find((s) => t >= s.from && t < s.to) ??
    plan.segments[plan.segments.length - 1]!
  );
}

// --- Drawing -----------------------------------------------------------------

const BG = "#0c0a0f",
  INK = "#edeae3",
  MUTED = "#8f8a93",
  DIM = "#2a272e";
const SANS = '"Inter Tight Variable", "Inter", system-ui, sans-serif',
  MONO = '"Geist Mono", ui-monospace, monospace';

const resolved = new Map<string, string>();
function colorOf(kind: StemKind): string {
  const raw = stemColor(kind);
  if (!raw.startsWith("var(")) return raw;
  let hit = resolved.get(raw);
  if (!hit) {
    const name = raw.slice(4, -1).trim();
    hit =
      getComputedStyle(document.documentElement).getPropertyValue(name).trim() ||
      "#8e9198";
    resolved.set(raw, hit);
  }
  return hit;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function fitText(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > max) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const [mix, ...stems] = MARKS[100];
  const fills = ["#ff5a36", "#2f6bff", "#7b4dff"];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 100, size / 100);
  ctx.fillStyle = INK;
  ctx.fill(new Path2D(mix));
  stems.forEach((d, i) => {
    ctx.fillStyle = fills[i]!;
    ctx.fill(new Path2D(d));
  });
  ctx.restore();
}

/** A cover when the song has no artwork: soft blobs in its stem colours. */
function drawGeneratedCover(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  lanes: StemKind[],
) {
  ctx.fillStyle = "#17141b";
  ctx.fillRect(x, y, s, s);
  lanes.slice(0, 4).forEach((k, i) => {
    const cx = x + s * [0.3, 0.72, 0.38, 0.75][i]!,
      cy = y + s * [0.32, 0.3, 0.74, 0.72][i]!;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.5);
    g.addColorStop(0, `${colorOf(k)}cc`);
    g.addColorStop(1, `${colorOf(k)}00`);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, s, s);
  });
}

function clock(t: number) {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * One frame at clip time `t`. Layout follows the shorts template: header,
 * cover with the "what you hear" pill, title, stem chips, lanes with a
 * playhead, and the call to action, all inside TikTok/Reels safe zones.
 */
export function drawShortFrame(
  ctx: CanvasRenderingContext2D,
  plan: ShortPlan,
  song: ShortSong,
  t: number,
) {
  const W = SHORT_W,
    H = SHORT_H,
    seg = segmentAt(plan, t),
    songT = plan.startSec + t;
  const accent = seg.active.length === 1 ? colorOf(seg.active[0]!) : "#ff5a36";

  // Background with a glow in the colour of what is playing.
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 560, 0, W / 2, 560, 900);
  glow.addColorStop(0, `${accent}33`);
  glow.addColorStop(1, `${accent}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Header: logo + wordmark, "stem split".
  drawLogo(ctx, 72, 150, 52);
  ctx.fillStyle = INK;
  ctx.font = `600 46px ${SANS}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("timbrel", 140, 177);
  ctx.textAlign = "right";
  ctx.fillStyle = MUTED;
  ctx.font = `500 34px ${SANS}`;
  ctx.fillText("stem split", W - 72, 177);

  // Cover, pulsing a little with the active stems' level.
  let level = 0;
  for (const k of seg.active) {
    const p = song.peaks[k];
    if (!p?.length) continue;
    const i = Math.floor((songT / song.durationSec) * p.length);
    level = Math.max(level, p[Math.min(p.length - 1, Math.max(0, i))] ?? 0);
  }
  const size = 640 * (1 + level * 0.025),
    cx = W / 2,
    cy = 590,
    x0 = cx - size / 2,
    y0 = cy - size / 2;
  ctx.save();
  roundRect(ctx, x0, y0, size, size, 36);
  ctx.clip();
  if (song.cover) ctx.drawImage(song.cover, x0, y0, size, size);
  else drawGeneratedCover(ctx, x0, y0, size, plan.lanes);
  ctx.restore();

  // Pill: what you're hearing right now.
  ctx.font = `600 40px ${SANS}`;
  const pillText = fitText(ctx, seg.label, 760);
  const pw = ctx.measureText(pillText).width + 120,
    ph = 84,
    px = cx - pw / 2,
    py = 860;
  ctx.fillStyle = "rgba(12,10,15,0.86)";
  roundRect(ctx, px, py, pw, ph, ph / 2);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(px + 48, py + ph / 2, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.textAlign = "left";
  ctx.fillText(pillText, px + 76, py + ph / 2 + 2);

  // Title, artist and clock.
  ctx.textAlign = "left";
  // Long titles shrink (down to 46 px) before they are cut.
  let titlePx = 64;
  ctx.font = `700 ${titlePx}px ${SANS}`;
  while (titlePx > 46 && ctx.measureText(song.title).width > 760) {
    titlePx -= 2;
    ctx.font = `700 ${titlePx}px ${SANS}`;
  }
  ctx.fillStyle = INK;
  ctx.fillText(fitText(ctx, song.title, 760), 90, 1010);
  if (song.artist) {
    ctx.font = `500 40px ${SANS}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(fitText(ctx, song.artist, 760), 90, 1070);
  }
  ctx.textAlign = "right";
  ctx.font = `500 36px ${MONO}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(clock(songT), W - 90, 1010);

  // Stem chips.
  ctx.font = `600 32px ${SANS}`;
  let chipX = 90;
  const chipY = 1130,
    chipH = 72;
  const allOn = seg.active.length > 1 && plan.lanes.every((k) => seg.active.includes(k));
  const chips: { text: string; color: string; on: boolean }[] = [
    { text: "All", color: INK, on: allOn },
    ...plan.lanes.map((k) => ({
      text: label(k),
      color: colorOf(k),
      on: !allOn && seg.active.includes(k),
    })),
  ];
  for (const chip of chips) {
    const w = ctx.measureText(chip.text).width + 84;
    if (chipX + w > W - 72) break;
    roundRect(ctx, chipX, chipY, w, chipH, chipH / 2);
    ctx.fillStyle = chip.on ? chip.color : "#1c1920";
    ctx.fill();
    const onInk = chip.color === INK ? BG : "#fff";
    ctx.beginPath();
    ctx.arc(chipX + 32, chipY + chipH / 2, 8, 0, Math.PI * 2);
    ctx.fillStyle = chip.on ? onInk : chip.color;
    ctx.fill();
    ctx.fillStyle = chip.on ? onInk : MUTED;
    ctx.textAlign = "left";
    ctx.fillText(chip.text, chipX + 50, chipY + chipH / 2 + 2);
    chipX += w + 18;
  }

  // Lanes: the section's waveform per stem, lit when it is playing.
  const top = 1240,
    bottom = 1640,
    gap = 16,
    laneH = Math.min(120, (bottom - top - gap * (plan.lanes.length - 1)) / plan.lanes.length),
    wx = 300,
    ww = W - 90 - wx,
    bars = 120,
    barW = ww / bars;
  plan.lanes.forEach((k, i) => {
    const y = top + i * (laneH + gap),
      on = seg.active.includes(k),
      color = colorOf(k);
    ctx.fillStyle = "#151218";
    roundRect(ctx, wx - 12, y, ww + 24, laneH, 14);
    ctx.fill();
    ctx.textAlign = "left";
    ctx.font = `500 30px ${MONO}`;
    ctx.fillStyle = on ? color : "#5b5660";
    ctx.fillText(fitText(ctx, label(k).toUpperCase(), wx - 110), 90, y + laneH / 2 + 2);
    const p = song.peaks[k];
    if (!p?.length) return;
    for (let b = 0; b < bars; b++) {
      const at = plan.startSec + (b / bars) * plan.durationSec,
        idx = Math.floor((at / song.durationSec) * p.length),
        v = p[Math.min(p.length - 1, idx)] ?? 0,
        h = Math.max(4, v * (laneH - 16) * (plan.gains[k] ?? 1) ** 0.25);
      const played = (b / bars) * plan.durationSec <= t;
      ctx.fillStyle = on ? (played ? color : `${color}88`) : DIM;
      ctx.fillRect(wx + b * barW, y + (laneH - h) / 2, barW - 2.5, h);
    }
  });
  const phx = wx + (t / plan.durationSec) * ww;
  ctx.fillStyle = INK;
  ctx.fillRect(phx - 2, top - 14, 4, bottom - top + 28);

  if (song.hook && t < HOOK_SEC) drawHook(ctx, song.hook, t);

  // Call to action, above the platforms' caption area.
  ctx.textAlign = "center";
  ctx.font = `500 36px ${SANS}`;
  ctx.fillStyle = MUTED;
  ctx.fillText("Split any song into stems", W / 2, 1712);
  ctx.font = `700 44px ${SANS}`;
  ctx.fillStyle = INK;
  ctx.fillText(SHORT_URL, W / 2, 1768);
}

const HOOK_SEC = 3.2;
/** Big headline on a dark band across the cover; fades out at HOOK_SEC. */
function drawHook(ctx: CanvasRenderingContext2D, text: string, t: number) {
  const W = SHORT_W,
    alpha = Math.min(1, t / 0.15, (HOOK_SEC - t) / 0.35);
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.font = `800 76px ${SANS}`;
  const words = text.split(/\s+/),
    lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > W - 200 && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  const lh = 92,
    h = lines.length * lh + 70,
    y = 590 - h / 2;
  ctx.fillStyle = "rgba(12,10,15,0.88)";
  roundRect(ctx, 70, y, W - 140, h, 32);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((l, i) => ctx.fillText(l, W / 2, y + 35 + lh / 2 + i * lh));
  ctx.restore();
}

// --- Encoding ----------------------------------------------------------------

/** Loads the cover for canvas use; null when it is missing or blocked (CORS). */
export async function loadCover(url: string | null): Promise<ImageBitmap | null> {
  if (!url) return null;
  try {
    const response = await fetch(url, { mode: "cors" });
    if (!response.ok) return null;
    return await createImageBitmap(await response.blob());
  } catch {
    return null;
  }
}

export async function ensureShortFonts() {
  await Promise.all(
    [`700 64px ${SANS}`, `600 40px ${SANS}`, `500 36px ${SANS}`, `500 30px ${MONO}`].map(
      (f) => document.fonts.load(f).catch(() => null),
    ),
  );
}

export function shortSupported(): boolean {
  return typeof VideoEncoder !== "undefined" && typeof AudioEncoder !== "undefined";
}

/** Renders the plan to an MP4. `onProgress` gets 0..1. */
export async function encodeShort(opts: {
  engine: StudioEngine;
  plan: ShortPlan;
  song: ShortSong;
  onProgress?: (p: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const { engine, plan, song, onProgress, signal } = opts;
  if (!shortSupported())
    throw new Error("Your browser can't make videos. Try Chrome, Edge or Safari.");
  await ensureShortFonts();

  const audio = await engine.renderSection({
    startSec: plan.startSec,
    durationSec: plan.durationSec,
    stems: (Object.keys(plan.gains) as StemKind[]).map((kind) => ({
      kind,
      steps: plan.segments.map((s) => ({
        at: s.from,
        gain: s.active.includes(kind) ? (plan.gains[kind] ?? 1) * (s.boost ?? 1) : 0,
      })),
    })),
  });
  onProgress?.(0.08);

  const format = new Mp4OutputFormat({ fastStart: "in-memory" });
  const videoCodec = await getFirstEncodableVideoCodec(
    ["avc", "hevc", "vp9", "av1"].filter((c) =>
      format.getSupportedVideoCodecs().includes(c as never),
    ) as never,
    { width: SHORT_W, height: SHORT_H },
  );
  const audioCodec = await getFirstEncodableAudioCodec(
    ["aac", "opus"].filter((c) =>
      format.getSupportedAudioCodecs().includes(c as never),
    ) as never,
    { numberOfChannels: 2, sampleRate: audio.sampleRate },
  );
  if (!videoCodec || !audioCodec)
    throw new Error("Your browser can't encode MP4 video. Try Chrome, Edge or Safari.");

  const canvas = document.createElement("canvas");
  canvas.width = SHORT_W;
  canvas.height = SHORT_H;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const output = new Output({ format, target: new BufferTarget() });
  const video = new CanvasSource(canvas, {
    codec: videoCodec,
    quality: QUALITY_HIGH,
    keyFrameInterval: 2,
  });
  const sound = new AudioBufferSource({ codec: audioCodec, quality: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: SHORT_FPS });
  output.addAudioTrack(sound);
  output.setMetadataTags({
    title: song.title,
    artist: song.artist ?? undefined,
    comment: `Made with Timbrel · ${SHORT_URL}`,
  });
  await output.start();
  try {
    await sound.add(audio);
    const frames = Math.round(plan.durationSec * SHORT_FPS);
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      drawShortFrame(ctx, plan, song, i / SHORT_FPS);
      await video.add(i / SHORT_FPS, 1 / SHORT_FPS);
      if (i % 15 === 0) onProgress?.(0.08 + 0.9 * (i / frames));
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => undefined);
    throw e;
  }
  onProgress?.(1);
  return new Blob([output.target.buffer!], { type: "video/mp4" });
}

export function shortCaption(title: string, plan: ShortPlan) {
  const what = plan.segments.length === 1 ? plan.segments[0]!.label : "Pulled apart, stem by stem";
  return `${title}: ${what}. Split with Timbrel, ${SHORT_URL} #stems #musician #playalong`;
}
