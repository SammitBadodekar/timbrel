/**
 * Shared pieces for the landing's faux Timbrel UI: stem identities, seeded
 * waveforms and the look tokens that map the studio's dark system onto the
 * stageshow kit (look.css).
 */
import type { CSSProperties } from "react";
import { envelope, type Voice } from "../lib/envelope";

export type Stem =
  | "vocals"
  | "drums"
  | "bass"
  | "guitar"
  | "piano"
  | "synth"
  | "strings"
  | "other";

/** "Colour means sound": a stem keeps its hue everywhere, and nothing else gets one. */
export const STEM_COLOR: Record<Stem, string> = {
  vocals: "#ff5a36",
  drums: "#2f6bff",
  bass: "#7b4dff",
  guitar: "#f2a100",
  piano: "#13a37b",
  synth: "#e0409a",
  strings: "#0aa2c0",
  other: "#8e9198",
};

export const STEM_NAME: Record<Stem, string> = {
  vocals: "Vocals",
  drums: "Drums",
  bass: "Bass",
  guitar: "Guitar",
  piano: "Piano",
  synth: "Synth",
  strings: "Strings",
  other: "Other",
};

export const hue = (stem: Stem) => ({ "--hue": STEM_COLOR[stem] }) as CSSProperties;

/** mulberry32: the same seed draws the same waveform on every render. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Per-stem waveform character, after the studio's hero: how jumpy, and the quietest bar. */
const CHARACTER: Record<Stem, { jitter: number; seed: number; floor: number }> = {
  vocals: { jitter: 0.55, seed: 11, floor: 0.3 },
  guitar: { jitter: 0.5, seed: 23, floor: 0.3 },
  piano: { jitter: 0.3, seed: 37, floor: 0.45 },
  drums: { jitter: 0.9, seed: 41, floor: 0.15 },
  bass: { jitter: 0.18, seed: 53, floor: 0.55 },
  synth: { jitter: 0.45, seed: 67, floor: 0.3 },
  strings: { jitter: 0.22, seed: 79, floor: 0.5 },
  other: { jitter: 0.35, seed: 83, floor: 0.35 },
};

/**
 * Vertical bars along a lane, as one path. `sections` shapes the loudness over
 * the song (0..1 per segment), so a chorus reads louder than a verse.
 */
export function wavePath(
  stem: Stem | "mix",
  width: number,
  height: number,
  opts: { step?: number; sections?: number[]; seed?: number } = {},
) {
  const { step = 4, sections = [0.55, 0.8, 1, 0.7, 1, 0.6] } = opts;
  const ch = stem === "mix" ? { jitter: 0.5, seed: 7, floor: 0.35 } : CHARACTER[stem];
  const rnd = seeded(opts.seed ?? ch.seed);
  const mid = height / 2;
  let d = "",
    smooth = 0.5;
  for (let x = step / 2; x < width; x += step) {
    const u = x / width;
    const env = sections[Math.min(sections.length - 1, Math.floor(u * sections.length))]!;
    smooth = smooth * (1 - ch.jitter) + rnd() * ch.jitter;
    const h = Math.max(1, (mid - 1.5) * env * (ch.floor + (1 - ch.floor) * smooth));
    d += `M${x.toFixed(1)} ${(mid - h).toFixed(1)}V${(mid + h).toFixed(1)}`;
  }
  return d;
}

export function Wave({
  stem,
  width,
  height,
  color,
  strokeWidth = 2,
  className,
  sections,
  step,
  seed,
}: {
  stem: Stem | "mix";
  width: number;
  height: number;
  color?: string;
  strokeWidth?: number;
  className?: string;
  sections?: number[];
  step?: number;
  seed?: number;
}) {
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <path
        d={wavePath(stem, width, height, { sections, step, seed })}
        stroke={color ?? (stem === "mix" ? "#f4f2ec" : STEM_COLOR[stem])}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * A stem's own envelope across a lane (src/lib/envelope.ts), so each part
 * reads as itself and matches everywhere it's drawn: the hero, Split,
 * Practice and the bento. `bars` is how many 4/4 bars the lane spans;
 * `sections` adds the song's own dynamics on top.
 */
export function laneWavePath(
  stem: Voice,
  width: number,
  height: number,
  opts: { step?: number; seed?: number; gain?: number; sections?: number[]; bars?: number; startBar?: number; swellAt?: number } = {},
) {
  const { step = 4, gain = 1, sections = [1], bars = 8 } = opts;
  const n = Math.max(1, Math.floor(width / step));
  const amps = envelope(stem, n, { bars, seed: opts.seed, startBar: opts.startBar, swellAt: opts.swellAt });
  const mid = height / 2;
  const max = (mid - 1) * gain;
  let d = "";
  for (let i = 0; i < n; i++) {
    const x = step / 2 + i * step;
    const env = sections[Math.min(sections.length - 1, Math.floor((x / width) * sections.length))]!;
    const h = Math.max(0.8, max * amps[i]! * env);
    d += `M${x.toFixed(1)} ${(mid - h).toFixed(1)}V${(mid + h).toFixed(1)}`;
  }
  return d;
}

/**
 * The studio's cover for a song that hasn't been split yet (StemCover's
 * "mix" variant): one grey waveform, quiet bars drawn as dots. No stem has a
 * colour until the song is separated.
 */
export function MonoCover({ width, height, seed = 31 }: { width: number; height: number; seed?: number }) {
  const rnd = seeded(seed);
  const bars = 26;
  const step = width / bars;
  const bw = step * 0.48;
  const mid = height / 2;
  let solid = "",
    dots = "",
    sm = 0.5;
  for (let i = 0; i < bars; i++) {
    sm = sm * 0.5 + rnd() * 0.5;
    const x = (i * step + (step - bw) / 2).toFixed(2);
    const quiet = i % 9 === 7 || i % 13 === 4;
    if (quiet) {
      dots += `M${x} ${(mid - 0.6).toFixed(2)}h${bw.toFixed(2)}v1.2h-${bw.toFixed(2)}Z`;
      continue;
    }
    const h = Math.max(1.4, height * 0.62 * (0.3 + 0.7 * sm));
    solid += `M${x} ${(mid - h / 2).toFixed(2)}h${bw.toFixed(2)}v${h.toFixed(2)}h-${bw.toFixed(2)}Z`;
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={dots} fill="#a9a59c" opacity={0.55} />
      <path d={solid} fill="#a9a59c" />
    </svg>
  );
}
