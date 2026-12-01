/**
 * Generated covers (approved Pen frames 02 / 02s, IMPLEMENTATION-PLAN.md
 * "Generated cover algorithms"). Pure geometry on a 100×100 viewBox, fully
 * deterministic from song id + stems + stemEnergy + bpm.
 *
 * Families: orbit (annuli around a corner, with a hub), record (centred
 * vinyl), stripes (one pass of angled bands), dots (10-column field coloured
 * by column) and tiles (song map: sections × stems). Songs that aren't
 * separated get the dots geometry in mono (#EDEAE3 at 55%).
 */
import { stemColor } from "../../lib/stemColors";
import type { StemEnergy } from "../../lib/api-types";

export type CoverFamily = "orbit" | "record" | "stripes" | "dots" | "tiles";
export const FAMILIES: readonly CoverFamily[] = [
  "orbit",
  "record",
  "stripes",
  "dots",
  "tiles",
];

export const GROUND = "#0F0F0E";
export const VINYL = "#151514";
export const LABEL = "#EDEAE3";
export const SPINDLE = "#0B0B0A";

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32: small seeded PRNG in [0, 1). */
export function rng(seed: number) {
  let a = seed || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- stems

const FAMILY_ORDER = [
  /vocal|voice/,
  /drum|kick|snare|tom|hh|cymbal|perc/,
  /bass/,
  /guitar/,
  /piano|keys|organ/,
  /synth/,
  /string|violin|cello/,
];
/** Canonical (mixer) order: vocals, drums, bass, guitar, keys, synth, strings, …, other. */
export function mixerRank(kind: string) {
  if (kind === "other") return FAMILY_ORDER.length + 1;
  const i = FAMILY_ORDER.findIndex((re) => re.test(kind));
  return i === -1 ? FAMILY_ORDER.length : i;
}
export const byMixerOrder = (a: string, b: string) =>
  mixerRank(a) - mixerRank(b);

export interface StemShare {
  kind: string;
  color: string;
  /** Share of the song's energy, 0..1; all shares sum to 1. */
  share: number;
}

/**
 * Stems in canonical order with their energy shares. Missing energy (older
 * songs, or before the server computed it) falls back to seeded weights so the
 * cover is still stable.
 */
export function stemShares(
  id: string,
  stems: readonly string[],
  energy?: StemEnergy | null,
): StemShare[] {
  const kinds = [...new Set(stems)].sort(byMixerOrder);
  if (!kinds.length) return [];
  const r = rng(hashString(`${id}:energy`));
  const raw = kinds.map((kind) => {
    const e = energy?.[kind as keyof StemEnergy];
    if (typeof e === "number" && Number.isFinite(e) && e > 0) return e;
    return (0.4 + r() * 0.8) * (/vocal/.test(kind) ? 1.5 : kind === "other" ? 0.5 : 1);
  });
  const total = raw.reduce((a, b) => a + b, 0) || 1;
  return kinds.map((kind, i) => ({
    kind,
    color: stemColor(kind),
    share: raw[i]! / total,
  }));
}

// ---------------------------------------------------------------- shapes

export type Shape =
  | {
      t: "circle";
      cx: number;
      cy: number;
      r: number;
      fill?: string;
      stroke?: string;
      sw?: number;
      o?: number;
    }
  | {
      t: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      rx?: number;
      fill: string;
      o?: number;
      /** rotate(deg) about (cx, cy) */
      rot?: [number, number, number];
    }
  | { t: "path"; d: string; fill: string; o?: number };

export interface CoverSpec {
  family: CoverFamily | "mono";
  shapes: Shape[];
  /** Seeded radial light origin in 0..1 (objectBoundingBox). */
  light: [number, number];
  /** Grain: one path of 1-unit specks. */
  grain: string;
  /** Edge darkness of the vignette (0..1). */
  vignette: number;
  ground: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function grainPath(seed: number, count = 120) {
  const r = rng(seed ^ 0x9e3779b9);
  let d = "";
  for (let i = 0; i < count; i++) {
    const x = r2(r() * 99.4),
      y = r2(r() * 99.4),
      s = r() < 0.25 ? 0.9 : 0.6;
    d += `M${x} ${y}h${s}v${s}h-${s}Z`;
  }
  return d;
}

const CORNERS: [number, number][] = [
  [15, 85],
  [85, 15],
  [15, 15],
  [85, 85],
];

function orbit(shares: StemShare[], r: () => number) {
  const [cx0, cy0] = CORNERS[Math.floor(r() * 4)]!;
  const cx = r2(cx0 + (r() - 0.5) * 8),
    cy = r2(cy0 + (r() - 0.5) * 8);
  const hub = 7,
    gap = 2.6,
    // Far enough to cover the opposite corner.
    reach = Math.hypot(Math.max(cx, 100 - cx), Math.max(cy, 100 - cy)) + 2;
  const shapes: Shape[] = [];
  let radius = hub + gap,
    i = 0;
  while (radius < reach && i < 200) {
    const s = shares[i % shares.length]!;
    const w = Math.max(2, s.share * 22);
    shapes.push({ t: "circle", cx, cy, r: r2(radius + w / 2), stroke: s.color, sw: r2(w) });
    radius += w + gap;
    i++;
  }
  shapes.push({ t: "circle", cx, cy, r: hub, fill: LABEL, o: 0.85 });
  shapes.push({ t: "circle", cx, cy, r: 1.4, fill: SPINDLE });
  return { shapes, light: [cx / 100, cy / 100] as [number, number] };
}

function record(shares: StemShare[]) {
  const shapes: Shape[] = [{ t: "circle", cx: 50, cy: 50, r: 49.5, fill: VINYL }];
  const label = 11,
    groove = 0.9;
  let outer = 48,
    i = 0;
  while (i < 200) {
    const s = shares[i % shares.length]!;
    const w = Math.max(2.5, s.share * 20);
    if (outer - w < label + 1.5) break;
    shapes.push({ t: "circle", cx: 50, cy: 50, r: r2(outer - w / 2), stroke: s.color, sw: r2(w) });
    outer -= w + groove;
    i++;
  }
  shapes.push({ t: "circle", cx: 50, cy: 50, r: label, fill: LABEL });
  shapes.push({ t: "circle", cx: 50, cy: 50, r: 1.6, fill: SPINDLE });
  return { shapes, light: [0.46, 0.44] as [number, number] };
}

function stripes(id: string, shares: StemShare[], bpm: number | null | undefined) {
  const r2nd = rng(hashString(`${id}:angle`));
  const sign = r2nd() < 0.5 ? -1 : 1;
  const angle = sign * (15 + r2nd() * 60);
  const rad = (angle * Math.PI) / 180;
  // Extent of the square across the stripes (along the normal).
  const span = 100 * (Math.abs(Math.sin(rad)) + Math.abs(Math.cos(rad)));
  const gap = 1.2 + 90 / Math.max(40, Math.min(240, bpm || 100));
  let widths = shares.map((s) => Math.max(2, s.share * 42));
  const total = () => widths.reduce((a, b) => a + b, 0) + gap * (shares.length - 1);
  // One pass only, keeping at least 30% of the cover dark.
  if (total() > span * 0.7) {
    const k = (span * 0.7 - gap * (shares.length - 1)) / widths.reduce((a, b) => a + b, 0);
    widths = widths.map((w) => Math.max(1.2, w * k));
  }
  const t = total();
  const shift = (r2nd() - 0.5) * Math.max(0, span * 0.8 - t);
  let offset = -t / 2 + shift;
  const shapes: Shape[] = shares.map((s, i) => {
    const w = widths[i]!;
    const c = offset + w / 2;
    offset += w + gap;
    // The rect's local y axis is the stripe normal after rotate(angle).
    const nx = -Math.sin(rad) * c,
      ny = Math.cos(rad) * c;
    return {
      t: "rect",
      x: r2(50 + nx - 90),
      y: r2(50 + ny - w / 2),
      w: 180,
      h: r2(w),
      fill: s.color,
      rot: [r2(angle), r2(50 + nx), r2(50 + ny)],
    };
  });
  return { shapes, light: [0.3 + r2nd() * 0.4, 0.3 + r2nd() * 0.4] as [number, number] };
}

/** Columns per stem by energy share (largest remainder), canonical order. */
function columnsByShare(shares: StemShare[], columns: number) {
  const exact = shares.map((s) => s.share * columns);
  const counts = exact.map(Math.floor);
  // Every audible stem gets a column while there are columns to give.
  shares.forEach((s, i) => {
    if (!counts[i] && s.share >= 0.04) counts[i] = 1;
  });
  let sum = counts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => [e - Math.floor(e), i] as const)
    .sort((a, b) => b[0] - a[0]);
  for (let k = 0; sum < columns; k = (k + 1) % order.length, sum++)
    counts[order[k]![1]]!++;
  while (sum > columns) {
    const i = counts.indexOf(Math.max(...counts));
    counts[i]!--;
    sum--;
  }
  const out: string[] = [];
  shares.forEach((s, i) => {
    for (let n = 0; n < counts[i]!; n++) out.push(s.color);
  });
  return out;
}

function dots(shares: StemShare[], r: () => number, mono: boolean) {
  const cols = 10,
    left = 11,
    right = 89,
    top = 26,
    bottom = 89;
  const sx = (right - left) / (cols - 1);
  const cy = (top + bottom) / 2,
    half = (bottom - top) / 2,
    sy = 4.3,
    maxSide = Math.floor(half / sy);
  const colours = mono ? Array(cols).fill(LABEL) : columnsByShare(shares, cols);
  // A smooth, song-like envelope: two humps plus jitter.
  const p1 = r() * Math.PI * 2,
    p2 = r() * Math.PI * 2,
    base = 0.45 + r() * 0.2;
  const shapes: Shape[] = [];
  for (let c = 0; c < cols; c++) {
    const x = left + c * sx;
    const amp = Math.min(
      1,
      Math.max(
        0.18,
        base +
          0.28 * Math.sin(c * 0.7 + p1) +
          0.16 * Math.sin(c * 1.9 + p2) +
          (r() - 0.5) * 0.18,
      ),
    );
    const n = Math.max(1, Math.round(amp * maxSide));
    for (let k = -n; k <= n; k++)
      shapes.push({
        t: "circle",
        cx: r2(x),
        cy: r2(cy + k * sy),
        r: 1.65,
        fill: colours[c] ?? LABEL,
        o: mono ? 0.55 : 1,
      });
  }
  return { shapes, light: [0.5, 0.35] as [number, number] };
}

function tiles(shares: StemShare[], r: () => number, sections?: number) {
  const cols = Math.max(3, Math.min(12, sections || 8)),
    rows = shares.length;
  const inset = 9,
    gap = 3.5;
  const cw = (100 - inset * 2 - gap * (cols - 1)) / cols,
    rh = (100 - inset * 2 - gap * (rows - 1)) / rows;
  // Seeded song form: choruses are the louder sections.
  const chorus = Array.from({ length: cols }, (_, c) =>
    c > 0 && (r() < 0.42 || (c % 4 === 3 && r() < 0.7)),
  );
  const shapes: Shape[] = [];
  shares.forEach((s, row) => {
    for (let c = 0; c < cols; c++) {
      const p = Math.min(
        0.95,
        0.25 + s.share * 2.4 + (chorus[c] ? 0.25 : 0) - (c === 0 ? 0.15 : 0),
      );
      if (r() > p) continue;
      const h = chorus[c] ? rh : rh * 0.62;
      shapes.push({
        t: "rect",
        x: r2(inset + c * (cw + gap)),
        y: r2(inset + row * (rh + gap) + (rh - h) / 2),
        w: r2(cw),
        h: r2(h),
        rx: Math.min(1.6, cw / 3),
        fill: s.color,
        o: 0.85,
      });
    }
  });
  return { shapes, light: [0.35, 0.3] as [number, number] };
}

export interface CoverInput {
  id: string;
  stems: readonly string[];
  energy?: StemEnergy | null;
  bpm?: number | null;
  /** Analysis sections for the song-map tiles (8 when unknown). */
  sections?: number;
  /** Not separated yet (or failed): mono dots. */
  mono?: boolean;
  family?: CoverFamily;
}

/** The seeded family for a song, skipping families in `avoid`. */
export function chooseFamily(id: string, avoid: readonly CoverFamily[] = []) {
  const r = rng(hashString(`${id}:family`));
  const order = [...FAMILIES];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return order.find((f) => !avoid.includes(f)) ?? order[0]!;
}

/**
 * Families for a list in order: no family repeats within the previous two
 * generated covers where possible. Songs with real artwork don't take part.
 */
export function assignFamilies(
  songs: readonly { id: string; generated: boolean }[],
) {
  const out = new Map<string, CoverFamily>();
  const recent: CoverFamily[] = [];
  for (const s of songs) {
    if (!s.generated) continue;
    const f = chooseFamily(s.id, recent.slice(-2));
    out.set(s.id, f);
    recent.push(f);
  }
  return out;
}

export function coverSpec(input: CoverInput): CoverSpec {
  const seed = hashString(input.id);
  const r = rng(seed);
  const shares = stemShares(input.id, input.stems, input.energy);
  const base = { grain: grainPath(seed), ground: GROUND };
  if (input.mono || !shares.length) {
    const { shapes, light } = dots(shares, r, true);
    return { ...base, family: "mono", shapes, light, vignette: 0.4 };
  }
  const family = input.family ?? chooseFamily(input.id);
  const built =
    family === "orbit"
      ? orbit(shares, r)
      : family === "record"
        ? record(shares)
        : family === "stripes"
          ? stripes(input.id, shares, input.bpm)
          : family === "dots"
            ? dots(shares, r, false)
            : tiles(shares, r, input.sections);
  return { ...base, family, ...built, vignette: 0.15 };
}
