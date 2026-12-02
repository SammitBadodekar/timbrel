/**
 * Mixer music helpers. One beat map drives everything: the ruler, sections,
 * chords, loop snapping and the transport's bar/beat readout all read the
 * analysis through these functions (with the project's beat-grid nudge).
 */
import { transposeChord, type SongAnalysis } from "@core/web";

const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
/** Conventional spelling per pitch class: true = spell with flats. */
const MAJOR_FLAT = [false, true, false, true, false, true, false, false, true, false, true, false];
const MINOR_FLAT = [false, false, false, true, false, true, false, false, false, false, true, false];

function pitch(name: string): number {
  const n = name.replace("♭", "b").replace("♯", "#");
  const i = SHARPS.indexOf(n);
  return i >= 0 ? i : FLATS.indexOf(n);
}

export interface KeyInfo {
  /** "Db maj" — render through <ChordName>. */
  name: string;
  /** Root only, e.g. "Eb". */
  root: string;
  preferFlats: boolean;
}

/** "E♭ major" / "Eb major" / "C# minor" → spelled key, transposed. */
export function spellKey(key: string | null, semitones = 0): KeyInfo | null {
  const m = key?.trim().match(/^([A-G][#b♭♯]?)\s*(major|minor|maj|min|m)?$/i);
  if (!m) return null;
  const idx = pitch(m[1]![0]!.toUpperCase() + m[1]!.slice(1));
  if (idx < 0) return null;
  const minor = /^min|^m$/i.test(m[2] || "");
  const shifted = (((idx + semitones) % 12) + 12) % 12;
  const preferFlats = (minor ? MINOR_FLAT : MAJOR_FLAT)[shifted]!;
  const root = (preferFlats ? FLATS : SHARPS)[shifted]!;
  return { name: `${root} ${minor ? "min" : "maj"}`, root, preferFlats };
}

/** Chord as it now sounds, spelled to match the sounding key. */
export function soundingChord(label: string, semitones: number, preferFlats: boolean) {
  if (!label || label === "N") return "";
  if (semitones === 0) return label;
  return transposeChord(label, semitones, preferFlats);
}

/** Count of sorted `times` that are ≤ t (binary search). */
export function countAtOrBefore(times: number[], t: number): number {
  let lo = 0,
    hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface BeatMap {
  /** Downbeat times (with grid nudge), one per bar start. */
  bars: number[];
  beats: number[];
  beatsPerBar: number;
  bpm: number | null;
}

export function beatMap(analysis: SongAnalysis | null, offset: number): BeatMap {
  const bars = (analysis?.downbeatTimes || []).map((t) => t + offset);
  const beats = (analysis?.beatTimes || []).map((t) => t + offset);
  const counts: number[] = [];
  for (let i = 0; i + 1 < bars.length && counts.length < 64; i++)
    counts.push(
      countAtOrBefore(beats, bars[i + 1]! - 0.01) -
        countAtOrBefore(beats, bars[i]! - 0.01),
    );
  counts.sort((a, b) => a - b);
  const median = counts[counts.length >> 1];
  return {
    bars,
    beats,
    beatsPerBar: median && median >= 2 && median <= 12 ? median : 4,
    bpm: analysis?.bpm ?? null,
  };
}

/** 1-based bar and beat at song time t. */
export function barBeatAt(map: BeatMap, t: number) {
  const bar = countAtOrBefore(map.bars, t + 1e-3);
  if (!bar) return { bar: 1, beat: Math.max(1, countAtOrBefore(map.beats, t + 1e-3)) };
  const start = map.bars[bar - 1]!;
  const beat = countAtOrBefore(map.beats, t + 1e-3) - countAtOrBefore(map.beats, start - 1e-3);
  return { bar, beat: Math.max(1, beat) };
}

/** Nearest bar line to t (snapping); falls back to t without a beat map. */
export function snapToBar(map: BeatMap, t: number, duration: number): number {
  if (!map.bars.length) return Math.max(0, Math.min(duration, t));
  const lines = [...map.bars, duration];
  let best = lines[0]!;
  for (const b of lines) if (Math.abs(b - t) < Math.abs(best - t)) best = b;
  return Math.max(0, Math.min(duration, best));
}

/** Bar line `delta` bars away from the line nearest t. */
export function stepBar(map: BeatMap, t: number, delta: number, duration: number) {
  if (!map.bars.length) return Math.max(0, Math.min(duration, t + delta * 2));
  const lines = [...map.bars.filter((b) => b < duration - 0.05), duration];
  let i = 0;
  for (let j = 0; j < lines.length; j++)
    if (Math.abs(lines[j]! - t) < Math.abs(lines[i]! - t)) i = j;
  return lines[Math.max(0, Math.min(lines.length - 1, i + delta))]!;
}

/** "bars 39–54" for a loop (end is exclusive). */
export function loopBars(map: BeatMap, start: number, end: number) {
  if (!map.bars.length) return null;
  const a = Math.max(1, countAtOrBefore(map.bars, start + 0.05));
  const b = Math.max(a, countAtOrBefore(map.bars, end - 0.05));
  return { from: a, to: b };
}

/**
 * Analysis labels sections by similarity ("A", "B", …), not by role, so we
 * show "Section A" and number repeats: "Section A · 2".
 */
export function sectionNames(sections: SongAnalysis["sections"]): string[] {
  const seen = new Map<string, number>();
  const totals = new Map<string, number>();
  sections.forEach((s) => totals.set(s.label, (totals.get(s.label) || 0) + 1));
  return sections.map((s) => {
    const n = (seen.get(s.label) || 0) + 1;
    seen.set(s.label, n);
    const base = s.label.length <= 2 ? `Section ${s.label}` : s.label;
    return totals.get(s.label)! > 1 ? `${base} · ${n}` : base;
  });
}

/** Index of the timed label containing t, or -1. */
export function indexAt(spans: { startSec: number; endSec: number }[], t: number) {
  let lo = 0,
    hi = spans.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = spans[mid]!;
    if (t < s.startSec) hi = mid - 1;
    else if (t >= s.endSec) lo = mid + 1;
    else return mid;
  }
  return -1;
}

/**
 * One fader law for every lane: position p ∈ [0,1] → linear gain.
 * Cubic taper with 0 dB at p = 0.8, so the top 20% gives ≈ +5.8 dB headroom
 * and the lower half covers the useful −12…−40 dB range.
 */
export const UNITY_POS = 0.8;
export const posToGain = (p: number) => Math.pow(Math.max(0, p) / UNITY_POS, 3);
export const gainToPos = (g: number) => Math.min(1, Math.cbrt(Math.max(0, g)) * UNITY_POS);
export function formatDb(gain: number) {
  if (gain <= 0.0001) return "−∞ dB";
  const db = 20 * Math.log10(gain);
  const r = Math.abs(db) < 0.05 ? 0 : db;
  return `${r < 0 ? "−" : r > 0 ? "+" : ""}${Math.abs(r).toFixed(1)} dB`;
}

/** m:ss.t */
export function formatClock(t: number) {
  if (!Number.isFinite(t) || t < 0) t = 0;
  const tenths = Math.round(t * 10); // round first so 59.96 reads 1:00.0, not 0:60.0
  const m = Math.floor(tenths / 600);
  const s = (tenths - m * 600) / 10;
  return `${m}:${s.toFixed(1).padStart(4, "0")}`;
}

/** "2 h ago" style relative time for the top bar. */
export function ago(iso: string | undefined | null) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

/** Signed with a real minus: "−2", "+2", "0". */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/**
 * Mixer lane order: voices, kit, bass, guitars, keys, synths, strings, then
 * everything else, with the "other" remainder always last.
 */
const ORDER: RegExp[] = [
  /vocal|voice|choir/,
  /^drums$/,
  /drum|kick|snare|tom|hh|hat|cymbal|ride|crash|percussion/,
  /bass/,
  /guitar|banjo|mandolin|ukulele/,
  /piano|keys|organ|harpsichord|rhodes/,
  /synth|pad/,
  /string|violin|viola|cello|harp|orchestra/,
];
export function laneRank(kind: string): number {
  if (kind === "other") return 99;
  const i = ORDER.findIndex((re) => re.test(kind));
  return i < 0 ? 50 : i;
}
