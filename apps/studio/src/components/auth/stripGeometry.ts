/**
 * Geometry for the phone prism strip (DESIGN-SPEC "Responsive pass" A): the
 * input beam, an equilateral prism and six straight rays that end in six dots
 * on an arc. No lanes. Laid out in CSS px for the strip's actual width; the
 * beam stretches, the prism and fan stay centred in the room to its right.
 *
 * The dots are the play buttons, so their centres sit 44 px apart along the
 * arc (round 44 px hit areas that never overlap).
 */
import { DEMO_STEMS, seeded, type DemoStem } from "./prismGeometry";

export const STRIP_H = 220;
/** Designed at 328 px (a 360 px phone minus 16 px gutters); narrower scales down. */
export const STRIP_MIN_W = 328;
export const DOT_R = 5;

const SIDE = 92;
const FAN_R = 118;
const FAN_DEG = 54;
const CY = 110;

type Pt = { x: number; y: number };
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const f = (n: number) => n.toFixed(1);

/** Per-stem waveform character, matching the desktop hero. */
const CHARACTER: Record<DemoStem, { jitter: number; seed: number; floor: number }> = {
  vocals: { jitter: 0.55, seed: 11, floor: 0.3 },
  guitar: { jitter: 0.5, seed: 23, floor: 0.3 },
  piano: { jitter: 0.3, seed: 37, floor: 0.45 },
  drums: { jitter: 0.9, seed: 41, floor: 0.15 },
  bass: { jitter: 0.18, seed: 53, floor: 0.55 },
  synth: { jitter: 0.45, seed: 67, floor: 0.3 },
};

export interface StripRay {
  stem: DemoStem;
  inner: string;
  bars: string;
  dot: Pt;
}

export interface Strip {
  width: number;
  prism: string;
  glow: Pt;
  beam: string;
  /** Right end of the beam: the clip rect for the draw-in runs to here. */
  beamEndX: number;
  rays: StripRay[];
}

/** Bars standing perpendicular to a straight segment, swelling from `h0` to `h1`. */
function barsBetween(a: Pt, b: Pt, step: number, h0: number, h1: number, seed: number, jitter: number, floor: number) {
  const rnd = seeded(seed);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const nx = -(b.y - a.y) / len,
    ny = (b.x - a.x) / len;
  let d = "",
    smooth = 0.5;
  for (let s = 2; s <= len; s += step) {
    const u = s / len;
    smooth = smooth * (1 - jitter) + rnd() * jitter;
    const env = h0 + (h1 - h0) * Math.pow(u, 1.1);
    const h = Math.max(1, env * (floor + (1 - floor) * smooth));
    const p = lerp(a, b, u);
    d += `M${f(p.x - nx * h)} ${f(p.y - ny * h)}L${f(p.x + nx * h)} ${f(p.y + ny * h)}`;
  }
  return d;
}

export function buildStrip(width: number): Strip {
  const w = Math.max(width, STRIP_MIN_W);
  const c = { x: 170 + (w - STRIP_MIN_W) / 2, y: CY };
  const apex = { x: c.x, y: c.y - SIDE / Math.sqrt(3) };
  const right = { x: c.x + SIDE / 2, y: c.y + SIDE / (2 * Math.sqrt(3)) };
  const left = { x: c.x - SIDE / 2, y: right.y };
  const entry = lerp(left, apex, 0.51);

  // The beam stops just short of the prism face, like the desktop hero.
  const start = { x: 4, y: 206 };
  const beamLen = Math.hypot(entry.x - start.x, entry.y - start.y);
  const beamEnd = lerp(start, entry, (beamLen - 6) / beamLen);
  const beam = barsBetween(start, beamEnd, 5, 1.5, 18, 7, 0.45, 0.35);

  const rays = DEMO_STEMS.map((stem, i): StripRay => {
    const exit = lerp(apex, right, 0.2 + i * 0.12);
    const a = ((-FAN_DEG + (i * 2 * FAN_DEG) / (DEMO_STEMS.length - 1)) * Math.PI) / 180;
    const dot = { x: c.x + FAN_R * Math.cos(a), y: c.y + FAN_R * Math.sin(a) };
    const len = Math.hypot(dot.x - exit.x, dot.y - exit.y);
    const stop = lerp(exit, dot, (len - DOT_R - 5) / len);
    const { jitter, seed, floor } = CHARACTER[stem];
    return {
      stem,
      inner: `M${f(entry.x)} ${f(entry.y)}L${f(exit.x)} ${f(exit.y)}`,
      bars: barsBetween(exit, stop, 3.6, 1, 7.5, seed, jitter, floor),
      dot,
    };
  });

  return {
    width: w,
    prism: `M${f(apex.x)} ${f(apex.y)}L${f(right.x)} ${f(right.y)}L${f(left.x)} ${f(left.y)}Z`,
    glow: c,
    beam,
    beamEndX: beamEnd.x + 20,
    rays,
  };
}
