import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { stemColor } from "../../lib/stemColors";
import {
  BEAM,
  DEMO_DURATION_SEC,
  DEMO_TITLE,
  ENTRY,
  HEADER_Y,
  PILL_W,
  PRISM,
  STAGE_H,
  STAGE_W,
  beamBars,
  buildRays,
  prismPath,
  stageLayout,
  type DemoStem,
  type StageLayout,
} from "./prismGeometry";
import { shouldPlayIntro } from "./introOnce";
import { DEMO_LABEL, formatDemoTime, useDemoPlayback } from "./useDemoPlayback";

/** "0:14 / 1:00" with thin spaces around the slash (board A1). */
const timecode = (sec: number) =>
  `${formatDemoTime(sec)}\u2009/\u2009${formatDemoTime(DEMO_DURATION_SEC)}`;

/**
 * Fits the stage to its frame. "contain" (side by side) fits width and height
 * and centres vertically; "width" (stacked, tablet portrait) fits the width and
 * sizes the frame to the stage. 1:1 at the 1440×900 board size.
 */
function useStageLayout(ref: React.RefObject<HTMLDivElement | null>, fit: "contain" | "width") {
  const [layout, setLayout] = useState<StageLayout & { top: number }>({
    ...stageLayout(STAGE_W, STAGE_H),
    top: 0,
  });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      const next = fit === "width" ? stageLayout(width) : stageLayout(width, height);
      const top = fit === "width" ? 0 : Math.max(0, Math.round((height - next.h) / 2));
      setLayout((prev) =>
        prev.s === next.s && prev.w === next.w && prev.top === top ? prev : { ...next, top },
      );
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, fit]);
  return layout;
}

/**
 * Sign-in hero (board 01): one mix beam enters the prism and leaves as six
 * stem rays. The header carries play/pause beside the timecode; each pill
 * solos its stem (persistent selected outline), and pressing the soloed pill
 * again returns to the full mix. Unsoloed rays drop to 35%; pills stay legible.
 */
export function PrismHero({ fit = "contain" }: { fit?: "contain" | "width" }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const { s, t, w, h, top } = useStageLayout(frameRef, fit);
  const laneTop = (y: number) => t + y * s;
  const [intro] = useState(shouldPlayIntro);
  const rays = useMemo(buildRays, []);
  const beam = useMemo(beamBars, []);

  const { source, playing, playPause, solo } = useDemoPlayback((fraction, sec) => {
    stageRef.current?.style.setProperty("--demo-p", fraction.toFixed(4));
    if (timeRef.current) timeRef.current.textContent = timecode(sec);
  });
  const soloed: DemoStem | null = source && source !== "mix" ? source : null;
  const live = (src: string) => playing && (source ?? "mix") === src;
  const beamAngle = (Math.atan2(BEAM.end.y - BEAM.start.y, BEAM.end.x - BEAM.start.x) * 180) / Math.PI;

  return (
    <div
      className={`prism-frame is-${fit}`}
      ref={frameRef}
      aria-label="Demo: one song split into stems"
      role="group"
      style={fit === "width" ? { height: h } : undefined}
    >
      <div
        ref={stageRef}
        className={`prism-stage${intro ? " is-intro" : ""}${playing ? " is-playing" : ""}`}
        data-solo={soloed ?? undefined}
        style={{ width: w, height: h, top }}
      >
        <div
          className="prism-art"
          style={s === 1 ? undefined : { transform: `translate(0, ${t}px) scale(${s})` }}
        >
          <svg
            className="prism-svg"
            width={STAGE_W}
            height={STAGE_H}
            viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
            aria-hidden="true"
          >
            <defs>
              <radialGradient id="prism-glow" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.07" />
                <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="prism-bloom" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.3" />
                <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="prism-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.06" />
                <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </linearGradient>
              <clipPath id="beam-clip">
                <rect className="beam-clip-rect" x={0} y={0} width={ENTRY.x} height={STAGE_H} />
              </clipPath>
            </defs>
            <ellipse cx={PRISM.apex.x} cy={307} rx={200} ry={170} fill="url(#prism-glow)" />

            {/* Input: the original mix, one white waveform beam. */}
            <g className={`prism-beam${live("mix") ? " is-live" : ""}`}>
              <g className="prism-beam-draw" clipPath={intro ? "url(#beam-clip)" : undefined}>
                <path d={beam} stroke="#F4F2EC" strokeOpacity={0.6} strokeWidth={1.9} />
              </g>
              <g
                className="prism-playhead"
                transform={`translate(${BEAM.start.x} ${BEAM.start.y}) rotate(${beamAngle})`}
              >
                <g className="prism-playhead-track" style={{ "--lane-len": `${BEAM.length}px` } as React.CSSProperties}>
                  <line x1={0} y1={-20} x2={0} y2={20} />
                </g>
              </g>
            </g>

            <path d={prismPath()} fill="url(#prism-fill)" />
            {rays.map((ray, i) => (
              <path
                key={ray.stem}
                className="prism-inner"
                data-stem={ray.stem}
                style={{ "--i": i } as React.CSSProperties}
                d={ray.inner}
                fill={stemColor(ray.stem)}
              />
            ))}
            <path
              d={prismPath()}
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity={0.7}
              strokeWidth={1.25}
              strokeLinejoin="round"
            />
            <circle cx={ENTRY.x} cy={ENTRY.y} r={12} fill="url(#prism-bloom)" />

            {rays.map((ray, i) => (
              <g
                key={ray.stem}
                className={`prism-ray${live(ray.stem) ? " is-live" : ""}`}
                data-stem={ray.stem}
                style={{ "--i": i } as React.CSSProperties}
              >
                <path d={ray.spine} fill="none" stroke={stemColor(ray.stem)} strokeOpacity={0.4} strokeWidth={1} />
                <path d={ray.bars} stroke={stemColor(ray.stem)} strokeWidth={1.8} />
                <g className="prism-playhead" transform={`translate(${ray.lane.x0} 0)`}>
                  <g
                    className="prism-playhead-track"
                    style={{ "--lane-len": `${ray.lane.x1 - ray.lane.x0}px` } as React.CSSProperties}
                  >
                    <line x1={0} y1={ray.laneY - 16} x2={0} y2={ray.laneY + 16} />
                  </g>
                </g>
              </g>
            ))}
          </svg>
        </div>

        <div className="prism-head" style={{ top: HEADER_Y }}>
          <span className="prism-head-title">{DEMO_TITLE} · Interactive demo</span>
          <span className="prism-head-rule" aria-hidden="true" />
          <span className="prism-head-state" aria-live="polite">
            {soloed ? `Soloing ${DEMO_LABEL[soloed].toLowerCase()}` : "Full mix"}
          </span>
          <button
            type="button"
            className="prism-play"
            aria-label={playing ? "Pause demo" : "Play demo"}
            onClick={playPause}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
              {playing ? (
                <path d="M3.75 2.5v7M8.25 2.5v7" stroke="currentColor" strokeWidth={2} strokeLinecap="round" />
              ) : (
                <path d="M3.5 2.1 10 6l-6.5 3.9Z" fill="currentColor" />
              )}
            </svg>
          </button>
          <span className="prism-time tb-mono" ref={timeRef}>
            {timecode(0)}
          </span>
        </div>

        <div className="prism-preview" style={{ right: 0, width: PILL_W }}>
          {rays.map((ray) => (
            <button
              key={ray.stem}
              type="button"
              className="prism-pill"
              data-selected={soloed === ray.stem || undefined}
              style={{ top: laneTop(ray.laneY) }}
              aria-pressed={soloed === ray.stem}
              aria-label={`Solo ${DEMO_LABEL[ray.stem].toLowerCase()}`}
              onClick={() => solo(ray.stem)}
            >
              <span className="prism-pill-dot" style={{ background: stemColor(ray.stem) }} />
              <span className="prism-pill-label">{DEMO_LABEL[ray.stem]}</span>
              <svg className="prism-pill-glyph" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M3.5 2.1 10 6l-6.5 3.9Z" fill="currentColor" />
              </svg>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
