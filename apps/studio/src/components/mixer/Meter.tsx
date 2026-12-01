/**
 * Neutral L/R output meter with a peak-hold tick. Taps the engine's master
 * bus with a channel splitter + two analysers (a passive fan-out: audio is
 * unchanged). Levels snap up and ease down with time-based smoothing that
 * equals 8% per frame at 60 Hz; the hold tick waits 1 s, then falls.
 */
import { useRef } from "react";
import { useStudioStore } from "../../store/studioStore";
import { useClock } from "../../lib/animation";
import type { StudioEngine } from "../../audio/StudioEngine";

interface Tap {
  analysers: [AnalyserNode, AnalyserNode];
  connect: () => void;
  buf: Float32Array<ArrayBuffer>;
}
const taps = new WeakMap<StudioEngine, Tap | null>();

function tapFor(engine: StudioEngine): Tap | null {
  if (taps.has(engine)) return taps.get(engine)!;
  let tap: Tap | null = null;
  try {
    // The engine keeps its graph private; a read-only tap on the master gain
    // is the least invasive way to meter what the listener actually hears.
    const internals = engine as unknown as { ctx?: AudioContext; master?: GainNode };
    const ctx = internals.ctx,
      master = internals.master;
    if (ctx && master) {
      const split = ctx.createChannelSplitter(2);
      const analysers = [ctx.createAnalyser(), ctx.createAnalyser()] as [
        AnalyserNode,
        AnalyserNode,
      ];
      analysers.forEach((a, i) => {
        a.fftSize = 1024;
        split.connect(a, i);
      });
      // The engine rewires master on tempo/pitch changes (disconnect()), so
      // re-assert the tap every frame; duplicate connect() calls are no-ops.
      const connect = () => {
        try {
          master.connect(split);
        } catch {
          /* context closed */
        }
      };
      connect();
      tap = { analysers, connect, buf: new Float32Array(1024) };
    }
  } catch {
    tap = null;
  }
  taps.set(engine, tap);
  return tap;
}

const SEGMENTS = 18,
  FLOOR_DB = -48;

export function Meter() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ level: [0, 0], hold: [0, 0], heldAt: [0, 0], last: 0 });
  useClock(() => {
    const c = canvas.current;
    if (!c) return;
    const s = useStudioStore.getState(),
      now = performance.now(),
      st = state.current;
    const dt = st.last ? Math.min(0.1, (now - st.last) / 1000) : 1 / 60;
    st.last = now;
    const k = 1 - Math.pow(1 - 0.08, dt * 60);
    const tap = s.engine && s.playing ? tapFor(s.engine) : null;
    tap?.connect();
    for (let ch = 0; ch < 2; ch++) {
      let target = 0;
      if (tap) {
        tap.analysers[ch]!.getFloatTimeDomainData(tap.buf);
        let peak = 0;
        for (let i = 0; i < tap.buf.length; i++) {
          const v = Math.abs(tap.buf[i]!);
          if (v > peak) peak = v;
        }
        const db = 20 * Math.log10(peak || 1e-6);
        target = Math.max(0, Math.min(1, (db - FLOOR_DB) / -FLOOR_DB));
      }
      // Snap outward, ease inward.
      st.level[ch] = target > st.level[ch]! ? target : st.level[ch]! + (target - st.level[ch]!) * k;
      if (st.level[ch]! >= st.hold[ch]!) {
        st.hold[ch] = st.level[ch]!;
        st.heldAt[ch] = now;
      } else if (now - st.heldAt[ch]! > 1000)
        st.hold[ch] = st.hold[ch]! + (st.level[ch]! - st.hold[ch]!) * k;
    }
    const dpr = window.devicePixelRatio || 1,
      w = c.clientWidth,
      h = c.clientHeight;
    if (!w || !h) return;
    if (c.width !== Math.round(w * dpr)) c.width = Math.round(w * dpr);
    if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const gap = 2,
      seg = (w - gap * (SEGMENTS - 1)) / SEGMENTS,
      rowH = (h - 4) / 2;
    for (let ch = 0; ch < 2; ch++) {
      const y = ch * (rowH + 4),
        lit = Math.round(st.level[ch]! * SEGMENTS),
        hold = Math.min(SEGMENTS - 1, Math.round(st.hold[ch]! * SEGMENTS) - 1);
      for (let i = 0; i < SEGMENTS; i++) {
        ctx.fillStyle =
          i < lit ? "rgba(244,242,236,0.88)" : "rgba(244,242,236,0.13)";
        ctx.fillRect(i * (seg + gap), y, seg, rowH);
      }
      if (hold >= 0 && hold >= lit) {
        ctx.fillStyle = "#f4f2ec";
        ctx.fillRect(hold * (seg + gap) + seg / 2 - 1, y - 1, 2, rowH + 2);
      }
    }
  });
  return (
    <div className="mx-meter" role="img" aria-label="Output level, left and right">
      <span className="mx-meter-labels" aria-hidden="true">
        <span>L</span>
        <span>R</span>
      </span>
      <canvas ref={canvas} />
    </div>
  );
}
