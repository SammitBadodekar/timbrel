/**
 * The mixer's visible time window, shared by the ruler, sections, chords,
 * lanes, loop band and playhead. Zoom animates the window (≤ 450 ms,
 * smooth-out) around a fixed anchor (loop centre or playhead); the span
 * interpolates geometrically so the zoom feels even at every step.
 */
import { create } from "zustand";

/** cubic-bezier(.22, 1, .36, 1) — the shared --ease-smooth-out. */
export function smoothOut(x: number) {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 14; i++) {
    const t = (lo + hi) / 2,
      u = 1 - t;
    const at = 3 * u * u * t * 0.22 + 3 * u * t * t * 0.36 + t * t * t;
    if (at < x) lo = t;
    else hi = t;
  }
  const t = (lo + hi) / 2,
    u = 1 - t;
  return 3 * u * u * t + 3 * u * t * t + t * t * t;
}

export const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** "bars" is the phone-only window of ~16 bars that follows the playhead. */
export type ZoomMode = "song" | "loop" | "bars";

interface ViewState {
  start: number;
  end: number;
  /** Pixel width of the timeline track (shared by every row). */
  width: number;
  mode: ZoomMode;
  setWidth: (width: number) => void;
  /** Jump without animation (first layout, duration change). */
  set: (start: number, end: number) => void;
  animateTo: (start: number, end: number, mode: ZoomMode) => void;
  /** Drag-pan: move the window to start at `start`, clamped to the song. */
  panTo: (start: number, duration: number) => void;
}

let raf = 0;

export const useView = create<ViewState>((set, get) => ({
  start: 0,
  end: 1,
  width: 0,
  mode: "song",
  setWidth(width) {
    if (Math.abs(width - get().width) >= 0.5) set({ width });
  },
  set(start, end) {
    cancelAnimationFrame(raf);
    set({ start, end });
  },
  animateTo(start, end, mode) {
    cancelAnimationFrame(raf);
    const from = get();
    set({ mode });
    if (reducedMotion() || from.end <= from.start) return set({ start, end });
    const span0 = from.end - from.start,
      span1 = end - start;
    const c0 = (from.start + from.end) / 2,
      c1 = (start + end) / 2;
    const ms = 420,
      t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms),
        e = smoothOut(k);
      const span = span0 * Math.pow(span1 / span0, e),
        c = c0 + (c1 - c0) * e;
      set({ start: c - span / 2, end: c + span / 2 });
      if (k < 1) raf = requestAnimationFrame(step);
      else set({ start, end });
    };
    raf = requestAnimationFrame(step);
  },
  panTo(start, duration) {
    cancelAnimationFrame(raf);
    const { start: s0, end: e0 } = get(),
      span = e0 - s0;
    if (span >= duration) return;
    const s = Math.max(0, Math.min(duration - span, start));
    set({ start: s, end: s + span });
  },
}));

/** A window of `bars` bars (or 30 s without a beat map) around time `t`. */
export function windowAround(
  t: number,
  bars: number[],
  count: number,
  duration: number,
): [number, number] {
  const barSec =
    bars.length > 1 ? (bars[bars.length - 1]! - bars[0]!) / (bars.length - 1) : 0;
  const span = Math.min(duration, barSec > 0 ? barSec * count : 30);
  const start = Math.max(0, Math.min(duration - span, t - span * 0.2));
  return [start, start + span];
}

/** Seconds → x px in the current window. */
export function xOf(t: number, v: { start: number; end: number; width: number }) {
  return ((t - v.start) / Math.max(1e-6, v.end - v.start)) * v.width;
}
export function tOf(x: number, v: { start: number; end: number; width: number }) {
  return v.start + (x / Math.max(1, v.width)) * (v.end - v.start);
}

/** Practice preferences that live only in the mixer (not in the project). */
interface PracticeState {
  countInBars: number;
  setCountInBars: (n: number) => void;
}
export const usePractice = create<PracticeState>((set) => ({
  countInBars: 0,
  setCountInBars: (countInBars) => set({ countInBars }),
}));
