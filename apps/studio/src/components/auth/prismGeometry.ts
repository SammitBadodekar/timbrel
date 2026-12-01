/**
 * Deterministic geometry for the sign-in prism hero (design/review/r13/01,
 * Pen frame `UWFDn`). Everything is in "stage" units: a fixed 790×480 box
 * that maps 1:1 onto the 1440×900 board with its origin at board (586, 240).
 * The spine curves, prism and inner wedges are the Pen paths verbatim (board
 * coordinates, shifted by the origin). Below board size the hero scales the
 * drawing (the "art": beam, prism, rays, lanes) but keeps the header and pill
 * column at native size so they stay legible and tappable; see `stageLayout`.
 */
export const STAGE_W = 790;
export const STAGE_H = 480;
const OX = 586;
const OY = 240;

/** Lane order follows the board, top to bottom. */
export type DemoStem = "vocals" | "guitar" | "piano" | "drums" | "synth" | "bass";
export const DEMO_STEMS: DemoStem[] = ["vocals", "guitar", "piano", "drums", "synth", "bass"];
export const DEMO_DURATION_SEC = 60;
export const DEMO_TITLE = "Night Drive";

/** Pill column: 122 × 32 pills, 18 px right of the lane ends, right-aligned to the stage. */
export const PILL_W = 122;
export const PILL_H = 32;
const LANE_END_X = 1236 - OX;
export const PILL_X = STAGE_W - PILL_W;
/** Demo header (title · solo state · play/pause · timecode), top-right. */
export const HEADER_Y = 248 - OY;
export const LANE_Y = [336, 408, 480, 552, 624, 696].map((y) => y - OY);

type Pt = { x: number; y: number };
const at = (x: number, y: number): Pt => ({ x: x - OX, y: y - OY });
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const f = (n: number) => n.toFixed(1);

/** mulberry32: small, fast, seedable. Same seed → same bars on every render. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Equilateral prism, side 280, apex up (Pen `hDZzF`: M924 385l140 242.5-280 0z). */
export const PRISM = {
  apex: at(924, 385),
  right: at(1064, 627.5),
  left: at(784, 627.5),
};
/** Where the white beam meets the left face (the entry bloom's centre). */
export const ENTRY = at(854, 506.2);

/* ── Input beam ─────────────────────────────────────────────────────────── */
const BEAM_START = at(606.5, 647.8);
const beamDir = (() => {
  const dx = ENTRY.x - BEAM_START.x,
    dy = ENTRY.y - BEAM_START.y,
    len = Math.hypot(dx, dy);
  return { x: dx / len, y: dy / len, len };
})();
/** The beam stops just short of the prism face. */
const BEAM_LEN = beamDir.len - 8;
export const BEAM = {
  start: BEAM_START,
  end: { x: BEAM_START.x + beamDir.x * BEAM_LEN, y: BEAM_START.y + beamDir.y * BEAM_LEN },
  length: BEAM_LEN,
};

/** Bars perpendicular to the beam (1.9 wide, ~5 px apart) that swell, then taper into the glass. */
export function beamBars(): string {
  const rnd = seeded(7);
  let d = "";
  let smooth = 0.5;
  const nx = -beamDir.y,
    ny = beamDir.x;
  for (let s = 0; s <= BEAM_LEN; s += 4.9) {
    const u = s / BEAM_LEN;
    smooth = smooth * 0.55 + rnd() * 0.45;
    const taper = Math.min(1, (BEAM_LEN - s) / 26);
    const env = (1.2 + 13 * Math.pow(u, 1.3)) * (0.25 + 0.75 * taper);
    const h = Math.max(1, env * (0.45 + 0.55 * smooth));
    const x = BEAM_START.x + beamDir.x * s,
      y = BEAM_START.y + beamDir.y * s;
    d += `M${f(x - nx * h)} ${f(y - ny * h)}L${f(x + nx * h)} ${f(y + ny * h)}`;
  }
  return d;
}

/* ── Stem rays ──────────────────────────────────────────────────────────── */
/** Pen spines (`Spine · …`): exit → short line → cubic → horizontal lane to x 1236. */
const SPINES: Record<DemoStem, string> = {
  vocals: "M964.6 455.3l33.2-22.3c73.2-49.1 94.1-97 174.2-97l64 0",
  guitar: "M975.4 474l37.3-14.3c58.5-22.4 75.2-51.7 139.3-51.7l84 0",
  piano: "M986.2 492.7l39.6-5.6c48-6.8 61.7-7.1 114.2-7.1l96 0",
  drums: "M996.9 511.3l39.8 3.5c43.4 3.8 55.8 37.2 103.3 37.2l96 0",
  synth: "M1007.7 530l38 12.4c50.5 16.4 65 81.6 120.3 81.6l70 0",
  bass: "M1018.5 548.7l34.3 20.6c55.1 33.1 70.8 126.7 131.2 126.7l52 0",
};
/** Pen inner wedges (`Inner · …`): from the entry, `l dx dy 5 8.7 z`. */
const INNER: Record<DemoStem, [number, number]> = {
  vocals: [108.1, -55.2],
  guitar: [118.9, -36.5],
  piano: [129.7, -17.9],
  drums: [140.4, 0.8],
  synth: [151.2, 19.5],
  bass: [162, 38.1],
};

/** Per-stem waveform character: how jumpy bar heights are, and a seed. */
const CHARACTER: Record<DemoStem, { jitter: number; seed: number; floor: number }> = {
  vocals: { jitter: 0.55, seed: 11, floor: 0.35 },
  guitar: { jitter: 0.5, seed: 23, floor: 0.35 },
  piano: { jitter: 0.3, seed: 37, floor: 0.2 },
  drums: { jitter: 0.9, seed: 41, floor: 0.25 },
  synth: { jitter: 0.25, seed: 67, floor: 0.6 },
  bass: { jitter: 0.12, seed: 53, floor: 0.85 },
};

export interface Ray {
  stem: DemoStem;
  laneY: number;
  /** Thin wedge inside the glass, from the entry point to the exit point. */
  inner: string;
  /** The spine itself (drawn faint under the bars). */
  spine: string;
  /** Bars along the spine: 1.8 wide, every 3 px, standing on the curve's normal. */
  bars: string;
  /** The straight horizontal lane segment the playhead travels along. */
  lane: { x0: number; x1: number };
}

/** Samples a Pen spine ("M x y l dx dy c … l dx dy") into a dense polyline. */
function sampleSpine(d: string) {
  const n = d.match(/-?\d*\.?\d+/g)!.map(Number);
  const s = at(n[0]!, n[1]!);
  const a = { x: s.x + n[2]!, y: s.y + n[3]! };
  const c1 = { x: a.x + n[4]!, y: a.y + n[5]! },
    c2 = { x: a.x + n[6]!, y: a.y + n[7]! },
    b = { x: a.x + n[8]!, y: a.y + n[9]! };
  const end = { x: b.x + n[10]!, y: b.y + n[11]! };
  const pts: Pt[] = [];
  const line = (p: Pt, q: Pt) => {
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    for (let k = 0; k < len; k += 1) pts.push(lerp(p, q, k / len));
  };
  line(s, a);
  for (let k = 0; k <= 60; k++) {
    const t = k / 60,
      m = 1 - t;
    pts.push({
      x: m * m * m * a.x + 3 * m * m * t * c1.x + 3 * m * t * t * c2.x + t * t * t * b.x,
      y: m * m * m * a.y + 3 * m * m * t * c1.y + 3 * m * t * t * c2.y + t * t * t * b.y,
    });
  }
  line(b, end);
  pts.push(end);
  const path = `M${f(s.x)} ${f(s.y)}L${f(a.x)} ${f(a.y)}C${f(c1.x)} ${f(c1.y)} ${f(c2.x)} ${f(c2.y)} ${f(b.x)} ${f(b.y)}L${f(end.x)} ${f(end.y)}`;
  return { pts, exit: s, laneStart: b.x, path };
}

function barsAlong(pts: Pt[], stem: DemoStem, laneStart: number): string {
  const { jitter, seed, floor } = CHARACTER[stem];
  const rnd = seeded(seed);
  const acc = [0];
  for (let k = 1; k < pts.length; k++)
    acc.push(acc[k - 1]! + Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.y - pts[k - 1]!.y));
  const total = acc[acc.length - 1]!;
  let d = "",
    k = 1,
    smooth = 0.5,
    beat = 0;
  for (let s = 2; s <= total; s += 3) {
    while (k < pts.length - 1 && acc[k]! < s) k++;
    const p0 = pts[k - 1]!,
      p1 = pts[k]!,
      seg = acc[k]! - acc[k - 1]! || 1,
      t = (s - acc[k - 1]!) / seg;
    const p = lerp(p0, p1, t);
    // Normal to the path: bars stand perpendicular to the ray, upright on the lane.
    const nx = -(p1.y - p0.y) / seg,
      ny = (p1.x - p0.x) / seg;
    smooth = smooth * (1 - jitter) + rnd() * jitter;
    const u = s / total;
    let h = Math.max(1.4, (2 + 9 * Math.pow(u, 0.8)) * (floor + (1 - floor) * smooth));
    // Drums read as hits once the ray flattens into its lane.
    if (stem === "drums" && p.x >= laneStart) h = [3.5, 10.5, 3.5, 13.5][beat++ % 4]!;
    d += `M${f(p.x - nx * h)} ${f(p.y - ny * h)}L${f(p.x + nx * h)} ${f(p.y + ny * h)}`;
  }
  return d;
}

export function buildRays(): Ray[] {
  return DEMO_STEMS.map((stem, i) => {
    const { pts, laneStart, path } = sampleSpine(SPINES[stem]);
    const [dx, dy] = INNER[stem];
    return {
      stem,
      laneY: LANE_Y[i]!,
      inner: `M${f(ENTRY.x)} ${f(ENTRY.y)}l${dx} ${dy} 5 8.7z`,
      spine: path,
      bars: barsAlong(pts, stem, laneStart),
      lane: { x0: laneStart, x1: LANE_END_X },
    };
  });
}

export const prismPath = () =>
  `M${f(PRISM.apex.x)} ${f(PRISM.apex.y)}L${f(PRISM.right.x)} ${f(PRISM.right.y)}L${f(PRISM.left.x)} ${f(PRISM.left.y)}Z`;

/* ── Scaled layout ──────────────────────────────────────────────────────── */
/** The scalable art ends where the lanes end; the 18 px gap + 122 px column never scale. */
const ART_W = LANE_END_X;
const COLUMN_W = STAGE_W - ART_W;
const LANE0 = LANE_Y[0]!;
/** Below this the pills would overlap (lanes are 72 px apart at 1:1; touch pills are 44). */
const MIN_SCALE = 0.62;

export interface StageLayout {
  /** Scale of the art. */
  s: number;
  /** Vertical offset of the art: lane 1 stays put so the header keeps its native spacing. */
  t: number;
  w: number;
  h: number;
}

/**
 * Fit the stage into `width` (and `height`, when the frame has one). At 1:1
 * this returns the board layout exactly (s=1, t=0, 790×480).
 */
export function stageLayout(width: number, height?: number): StageLayout {
  let s = Math.min(1, (width - COLUMN_W) / ART_W);
  if (height != null) s = Math.min(s, (height - LANE0) / (STAGE_H - LANE0));
  s = Math.max(MIN_SCALE, s);
  return { s, t: LANE0 * (1 - s), w: COLUMN_W + ART_W * s, h: LANE0 + (STAGE_H - LANE0) * s };
}
