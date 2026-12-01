/**
 * Geometry for the landing hero prism, after the studio's sign-in hero
 * (design/review/r10/01-sign-in.png). Drawn once at build time in "stage"
 * units and scaled by the SVG viewBox. One builder makes both drawings:
 * the wide hero and the phone's compact version, which keeps the elbows and
 * bends its rays into six short labelled lanes.
 *
 * - The fan is centred on the prism's centroid: the six lanes sit at
 *   centroid ± 0.5, 1.5 and 2.5 lane pitches.
 * - Rays leave the right face at evenly spaced points, 18% to 82% of its
 *   length, and run straight to a rounded elbow, then along their lane.
 * - Bars stand perpendicular to their path and are spaced by arc length.
 * - Over the last stretch of each lane the bars follow that stem's real
 *   envelope (src/lib/envelope.ts, the same one the Split demo draws):
 *   vocal phrases with gaps, isolated drum hits, a sustained bass.
 * - The lanes fade to nothing over their last `fade` units (a mask in
 *   Prism.astro); the label dot sits just after the fade.
 */
import { envelope, seeded, type Voice } from "../../lib/envelope";

export { seeded };
export type DemoStem = "vocals" | "guitar" | "piano" | "drums" | "bass" | "synth";
/** Spectral order, top to bottom: the founder's prism look. */
export const DEMO_STEMS: DemoStem[] = ["vocals", "guitar", "piano", "drums", "bass", "synth"];
export const STEM_LABEL: Record<DemoStem, string> = {
  vocals: "Vocals",
  guitar: "Guitar",
  piano: "Piano",
  drums: "Drums",
  bass: "Bass",
  synth: "Synth",
};

type Pt = { x: number; y: number };
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const f = (n: number) => n.toFixed(1);
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export interface PrismConfig {
  w: number;
  h: number;
  /** Prism centroid. */
  c: Pt;
  side: number;
  lanePitch: number;
  /** Where each ray's straight run would meet its lane. */
  cornerX: number;
  elbowR: number;
  /** Beam start: x, and how far below the entry point. */
  beamX: number;
  beamDrop: number;
  /** Entry point along the left face (0 = left vertex, 1 = apex). */
  entryT: number;
  /** Bar spacing along the beam and the rays. */
  beamStep: number;
  rayStep: number;
  /** Beam: smallest and largest half-height. */
  beamMin: number;
  beamMax: number;
  /** Half the light's thickness where it leaves the glass. */
  exitHalf: number;
  /** The ray narrows to this half-height just outside the glass... */
  neck: number;
  /** ...then grows to this by the elbow. */
  rayMax: number;
  /** The last `envLen` units of each ray follow the stem's envelope. */
  envLen: number;
  /** The lanes fade out over their last `fade` units. */
  fade: number;
  stroke: number;
}

export const WIDE: PrismConfig = {
  w: 640,
  h: 400,
  c: { x: 255, y: 200 },
  side: 300,
  lanePitch: 64,
  cornerX: 505,
  elbowR: 36,
  beamX: 8,
  beamDrop: 128,
  entryT: 0.42,
  beamStep: 5.5,
  rayStep: 4.5,
  beamMin: 1.2,
  beamMax: 18,
  exitHalf: 4.5,
  neck: 2,
  rayMax: 13.5,
  envLen: 150,
  fade: 48,
  stroke: 2,
};

/** Phone: 290 wide beside a 56px label column, in a 358px column. */
export const COMPACT: PrismConfig = {
  w: 290,
  h: 168,
  c: { x: 80, y: 84 },
  side: 88,
  lanePitch: 22,
  cornerX: 172,
  elbowR: 12,
  beamX: 2,
  beamDrop: 50,
  entryT: 0.45,
  beamStep: 3.6,
  rayStep: 3.4,
  beamMin: 0.9,
  beamMax: 8.5,
  exitHalf: 2.4,
  neck: 1.1,
  rayMax: 7.4,
  envLen: 104,
  fade: 30,
  stroke: 1.6,
};

export interface Ray {
  stem: DemoStem;
  laneY: number;
  /** The band inside the glass: a wedge from the entry point to the exit. */
  inner: string;
  /** Bars along the ray: straight fan → rounded elbow → horizontal lane. */
  bars: string;
  /** Where the ray leaves the glass (its reveal starts here). */
  exit: Pt;
}

export interface PrismDrawing {
  cfg: PrismConfig;
  prism: string;
  centroid: Pt;
  beam: string;
  beamStart: Pt;
  /** The beam's reveal runs to here. */
  beamEndX: number;
  rays: Ray[];
  /** Smallest distance between neighbouring rays' straight runs. */
  clearance: number;
}

/** Which bars of the song each ray's tail shows, so the envelope reads at a glance. */
const TAIL: Record<DemoStem, { voice: Voice; bars: number; startBar: number }> = {
  vocals: { voice: "vocals", bars: 2.4, startBar: 0.55 },
  guitar: { voice: "guitar", bars: 2, startBar: 0 },
  piano: { voice: "piano", bars: 2.5, startBar: 0 },
  drums: { voice: "drums", bars: 2, startBar: 0 },
  bass: { voice: "bass", bars: 2, startBar: 0.3 },
  synth: { voice: "synth", bars: 2.6, startBar: 2.6 },
};

/** Detail before the tail: how jumpy, and the quietest bar. */
const CHARACTER: Record<DemoStem, { jitter: number; seed: number; floor: number }> = {
  vocals: { jitter: 0.55, seed: 11, floor: 0.3 },
  guitar: { jitter: 0.5, seed: 23, floor: 0.3 },
  piano: { jitter: 0.3, seed: 37, floor: 0.45 },
  drums: { jitter: 0.9, seed: 41, floor: 0.15 },
  bass: { jitter: 0.18, seed: 53, floor: 0.55 },
  synth: { jitter: 0.45, seed: 67, floor: 0.3 },
};

export function buildPrism(cfg: PrismConfig): PrismDrawing {
  const C = cfg.c;
  const H = (cfg.side * Math.sqrt(3)) / 2;
  const apex = { x: C.x, y: C.y - (2 * H) / 3 };
  const left = { x: C.x - cfg.side / 2, y: C.y + H / 3 };
  const right = { x: C.x + cfg.side / 2, y: C.y + H / 3 };
  const laneY = DEMO_STEMS.map((_, i) => C.y + (i - 2.5) * cfg.lanePitch);

  /* The white beam */
  const entry = lerp(left, apex, cfg.entryT);
  const beamStart = { x: cfg.beamX, y: entry.y + cfg.beamDrop };
  const bdx = entry.x - beamStart.x,
    bdy = entry.y - beamStart.y,
    blen = Math.hypot(bdx, bdy);
  const bdir = { x: bdx / blen, y: bdy / blen };
  const beamLen = blen - 4;
  let beam = "";
  {
    const rnd = seeded(7);
    const nx = -bdir.y,
      ny = bdir.x;
    let s0 = 0.5;
    for (let s = 0; s <= beamLen; s += cfg.beamStep) {
      const u = s / beamLen;
      s0 = s0 * 0.55 + rnd() * 0.45;
      const grow = cfg.beamMin + (cfg.beamMax - cfg.beamMin) * Math.pow(Math.min(1, u / 0.84), 1.4);
      const taper = u > 0.84 ? 1 - smooth((u - 0.84) / 0.16) * 0.78 : 1;
      const hh = Math.max(cfg.beamMin, grow * taper * (0.42 + 0.58 * s0));
      const x = beamStart.x + bdir.x * s,
        y = beamStart.y + bdir.y * s;
      beam += `M${f(x - nx * hh)} ${f(y - ny * hh)}L${f(x + nx * hh)} ${f(y + ny * hh)}`;
    }
  }

  /* Rays */
  const exitPoint = (i: number) => lerp(apex, right, 0.18 + (i * 0.64) / (DEMO_STEMS.length - 1));
  const path = (i: number) => {
    const s = exitPoint(i),
      ly = laneY[i]!,
      corner = { x: cfg.cornerX, y: ly };
    const dx = corner.x - s.x,
      dy = corner.y - s.y,
      len = Math.hypot(dx, dy);
    const r = Math.min(cfg.elbowR, len * 0.45) * Math.min(1, Math.abs(dy) / (cfg.lanePitch * 0.4) + 0.15);
    const a = { x: corner.x - (dx / len) * r, y: corner.y - (dy / len) * r };
    const c = { x: corner.x + r, y: ly };
    const pts: Pt[] = [];
    const straight = Math.hypot(a.x - s.x, a.y - s.y);
    for (let d = 0; d < straight; d += 0.5) pts.push(lerp(s, a, d / straight));
    for (let k = 0; k <= 48; k++) {
      const t = k / 48,
        m = 1 - t;
      pts.push({
        x: m * m * a.x + 2 * m * t * corner.x + t * t * c.x,
        y: m * m * a.y + 2 * m * t * corner.y + t * t * c.y,
      });
    }
    for (let x = c.x + 0.5; x <= cfg.w; x += 0.5) pts.push({ x, y: ly });
    return { pts, exit: s, dir: { x: dx / len, y: dy / len }, straight };
  };

  const bars = (pts: Pt[], stem: DemoStem, straight: number) => {
    const { jitter, seed, floor } = CHARACTER[stem];
    const rnd = seeded(seed);
    const acc = [0];
    for (let k = 1; k < pts.length; k++)
      acc.push(acc[k - 1]! + Math.hypot(pts[k]!.x - pts[k - 1]!.x, pts[k]!.y - pts[k - 1]!.y));
    const total = acc[acc.length - 1]!;
    const grownBy = Math.min(total, straight + cfg.envLen * 0.45);
    const tailFrom = total - cfg.envLen;
    const tail = TAIL[stem];
    const tailN = Math.ceil(cfg.envLen / cfg.rayStep) + 1;
    const env = envelope(tail.voice, tailN, { bars: tail.bars, startBar: tail.startBar });
    const neckLen = cfg.exitHalf * 4.8;
    let d = "",
      k = 1,
      sm = 0.5;
    for (let s = 1.5; s <= total; s += cfg.rayStep) {
      while (k < pts.length - 1 && acc[k]! < s) k++;
      const p0 = pts[k - 1]!,
        p1 = pts[k]!,
        seg = acc[k]! - acc[k - 1]! || 1,
        t = (s - acc[k - 1]!) / seg;
      const p = lerp(p0, p1, t);
      const nx = -(p1.y - p0.y) / seg,
        ny = (p1.x - p0.x) / seg;
      sm = sm * (1 - jitter) + rnd() * jitter;
      const base =
        s < neckLen
          ? cfg.exitHalf + (cfg.neck - cfg.exitHalf) * smooth(s / neckLen)
          : cfg.neck + (cfg.rayMax - cfg.neck) * smooth((s - neckLen) / (grownBy - neckLen));
      // Near the glass the light is even; the stem's character comes in as it travels,
      // and over the tail it is the stem's own envelope.
      const k2 = smooth((s - 10) / 60);
      const loose = floor + (1 - floor) * sm;
      const ti = Math.min(tailN - 1, Math.max(0, Math.round((s - tailFrom) / cfg.rayStep)));
      const intoTail = smooth((s - tailFrom) / (cfg.rayStep * 4));
      const shape = loose * (1 - intoTail) + env[ti]! * intoTail;
      const hh = Math.max(cfg.stroke * 0.5, base * (1 - k2 + k2 * shape));
      d += `M${f(p.x - nx * hh)} ${f(p.y - ny * hh)}L${f(p.x + nx * hh)} ${f(p.y + ny * hh)}`;
    }
    return d;
  };

  const wedge = (exit: Pt, dir: Pt) => {
    const nx = -dir.y,
      ny = dir.x;
    const enx = -bdir.y,
      eny = bdir.x;
    const e = cfg.exitHalf,
      n = cfg.exitHalf * 0.27;
    return (
      `M${f(entry.x - enx * n)} ${f(entry.y - eny * n)}` +
      `L${f(exit.x - nx * e)} ${f(exit.y - ny * e)}` +
      `L${f(exit.x + nx * e)} ${f(exit.y + ny * e)}` +
      `L${f(entry.x + enx * n)} ${f(entry.y + eny * n)}Z`
    );
  };

  const paths = DEMO_STEMS.map((_, i) => path(i));
  const rays: Ray[] = DEMO_STEMS.map((stem, i) => {
    const { pts, exit, dir, straight } = paths[i]!;
    return { stem, laneY: laneY[i]!, inner: wedge(exit, dir), bars: bars(pts, stem, straight), exit };
  });

  let clearance = Infinity;
  for (let i = 0; i < DEMO_STEMS.length - 1; i++) {
    const a = paths[i]!,
      b = paths[i + 1]!;
    clearance = Math.min(clearance, Math.abs((b.exit.x - a.exit.x) * a.dir.y - (b.exit.y - a.exit.y) * a.dir.x));
  }

  return {
    cfg,
    prism: `M${f(apex.x)} ${f(apex.y)}L${f(right.x)} ${f(right.y)}L${f(left.x)} ${f(left.y)}Z`,
    centroid: C,
    beam,
    beamStart,
    beamEndX: entry.x,
    rays,
    clearance,
  };
}
