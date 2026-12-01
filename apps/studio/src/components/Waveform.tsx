import { memo, useEffect, useRef } from "react";
import { useView, xOf } from "./mixer/view";
import { useStudioStore } from "../store/studioStore";

/**
 * How a stem is drawn. Transient stems (drums, vocals, guitars, keys…) read
 * best as discrete bars, where every hit is visible. Sustained, low stems
 * (bass, "other") are drawn as a filled envelope at 55% opacity with a 1.5 px
 * hue edge, because bars on a sustained low signal turn into an unreadable
 * solid block.
 */
export function waveStyle(kind: string): "bars" | "envelope" {
  return /bass|other/.test(kind) ? "envelope" : "bars";
}

interface WaveformProps {
  /** Per-bucket peak amplitude (from `peaks.json`), spanning the whole song. */
  peaks: number[];
  /** CSS colour (hex or `var(--stem-*)`). */
  color: string;
  dimmed: boolean;
  style?: "bars" | "envelope";
  /** Shared normaliser so every lane uses one amplitude scale. */
  scale?: number;
}

const BAR_PITCH = 4,
  BAR_WIDTH = 2,
  /** Waveforms use ~85% of the lane height. */
  FILL = 0.85;

/**
 * A single stem's waveform, drawn imperatively on a canvas from cached peaks
 * for the mixer's visible time window. Redraws on resize and on zoom (via the
 * view store, outside React), never on playhead movement.
 */
function WaveformBase({
  peaks,
  color,
  dimmed,
  style = "bars",
  scale = 1,
}: WaveformProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = canvas?.parentElement;
    if (!canvas || !wrap) return;
    canvas.style.color = color;
    const resolved = getComputedStyle(canvas).color || "#f4f2ec";

    const draw = (): void => {
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (!w || !h) return;
      const dpr = window.devicePixelRatio || 1;
      const bw = Math.round(w * dpr);
      const bh = Math.round(h * dpr);
      if (canvas.width !== bw) canvas.width = bw;
      if (canvas.height !== bh) canvas.height = bh;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const n = peaks.length;
      const duration = useStudioStore.getState().duration;
      if (!n || duration <= 0) return;
      const view = { ...useView.getState(), width: w };
      const mid = h / 2,
        half = (h * FILL) / 2;
      // Peak bucket range for pixel span [x0, x1).
      const peakIn = (x0: number, x1: number) => {
        const t0 = view.start + (x0 / w) * (view.end - view.start);
        const t1 = view.start + (x1 / w) * (view.end - view.start);
        if (t1 <= 0 || t0 >= duration) return -1;
        const i0 = Math.max(0, Math.floor((t0 / duration) * n));
        const i1 = Math.min(n, Math.max(i0 + 1, Math.ceil((t1 / duration) * n)));
        let p = 0;
        for (let i = i0; i < i1; i++) {
          const v = peaks[i]!;
          if (v > p) p = v;
        }
        return Math.min(1, p * scale);
      };
      // Song bounds in px (zoomed-out windows can extend past the song).
      const songX0 = Math.max(0, xOf(0, view)),
        songX1 = Math.min(w, xOf(duration, view));
      ctx.fillStyle = resolved;
      ctx.strokeStyle = resolved;
      if (style === "bars") {
        const first = Math.floor(songX0 / BAR_PITCH);
        for (let i = first; i * BAR_PITCH < songX1; i++) {
          const x = i * BAR_PITCH;
          const p = peakIn(x, x + BAR_PITCH);
          if (p < 0) continue;
          const amp = p * half;
          if (amp < 1.2) {
            // Silence reads as a quiet dotted centre line.
            ctx.globalAlpha = 0.55;
            ctx.fillRect(x, mid - 0.5, 1, 1);
            ctx.globalAlpha = 1;
          } else ctx.fillRect(x, mid - amp, BAR_WIDTH, amp * 2);
        }
        return;
      }
      // Envelope: smoothed columns, filled at 55% with a 1.5 px hue edge.
      const STEP = 2;
      const xs: number[] = [],
        amps: number[] = [];
      for (let x = Math.floor(songX0); x <= songX1; x += STEP) {
        const p = peakIn(x, x + STEP);
        xs.push(x);
        amps.push(Math.max(0.75, Math.max(0, p) * half));
      }
      const smooth = amps.map(
        (a, i) => (a * 2 + (amps[i - 1] ?? a) + (amps[i + 1] ?? a)) / 4,
      );
      if (!xs.length) return;
      ctx.beginPath();
      xs.forEach((x, i) =>
        i ? ctx.lineTo(x, mid - smooth[i]!) : ctx.moveTo(x, mid - smooth[i]!),
      );
      for (let i = xs.length - 1; i >= 0; i--)
        ctx.lineTo(xs[i]!, mid + smooth[i]!);
      ctx.closePath();
      ctx.globalAlpha = 0.55;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1.5;
      ctx.lineJoin = "round";
      ctx.stroke();
    };

    draw();
    let raf = 0;
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        draw();
      });
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(wrap);
    const unsubscribe = useView.subscribe((v, prev) => {
      if (v.start !== prev.start || v.end !== prev.end) schedule();
    });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      unsubscribe();
    };
  }, [peaks, color, style, scale]);

  return (
    <div className="mx-wave" data-dimmed={dimmed}>
      <canvas className="mx-wave-reveal waveform-reveal" ref={canvasRef} />
    </div>
  );
}

export default memo(WaveformBase);
