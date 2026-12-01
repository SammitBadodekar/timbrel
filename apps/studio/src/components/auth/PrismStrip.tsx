import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { stemColor } from "../../lib/stemColors";
import { DEMO_DURATION_SEC } from "./prismGeometry";
import { DOT_R, STRIP_H, STRIP_MIN_W, buildStrip } from "./stripGeometry";
import { shouldPlayIntro } from "./introOnce";
import {
  DEMO_LABEL,
  demoActionLabel,
  formatDemoTime,
  useDemoPlayback,
  type DemoSource,
} from "./useDemoPlayback";

function useWidth(ref: React.RefObject<HTMLDivElement | null>) {
  const [width, setWidth] = useState(STRIP_MIN_W);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/**
 * Phone hero (DESIGN-SPEC "Responsive pass" A): a ~220 px strip with the input
 * beam, the prism and six rays ending in dots. Tapping a dot plays that stem;
 * one "Listen to the demo" pill plays the mix and carries the time and the
 * progress rail. Same clock as the desktop hero; the live dot's ring reads the
 * same fraction as the rail.
 */
export function PrismStrip() {
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const width = useWidth(frameRef);
  const strip = useMemo(() => buildStrip(Math.round(width)), [width]);
  const scale = Math.min(1, width / STRIP_MIN_W);
  const [intro] = useState(shouldPlayIntro);

  const { source, playing, toggle } = useDemoPlayback((fraction, sec) => {
    stageRef.current?.style.setProperty("--demo-p", fraction.toFixed(4));
    if (timeRef.current)
      timeRef.current.textContent = `${formatDemoTime(sec)} / ${formatDemoTime(DEMO_DURATION_SEC)}`;
  });
  const live = (src: DemoSource) => playing && source === src;

  return (
    <div
      className="prism-strip-frame"
      ref={frameRef}
      role="group"
      aria-label="Demo: one song split into stems"
      style={{ height: STRIP_H * scale }}
    >
      <div
        ref={stageRef}
        className={`prism-strip${intro ? " is-intro" : ""}${playing ? " is-playing" : ""}`}
        data-source={playing ? source : undefined}
        style={{
          width: strip.width,
          height: STRIP_H,
          transform: scale < 1 ? `scale(${scale})` : undefined,
        }}
      >
        <svg
          className="prism-svg"
          width={strip.width}
          height={STRIP_H}
          viewBox={`0 0 ${strip.width} ${STRIP_H}`}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id="strip-glow" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0" stopColor="#F4F2EC" stopOpacity="0.07" />
              <stop offset="1" stopColor="#F4F2EC" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="strip-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#2A2A27" />
              <stop offset="1" stopColor="#1A1A18" />
            </linearGradient>
            <clipPath id="strip-beam-clip">
              <rect className="beam-clip-rect" x={0} y={0} width={strip.beamEndX} height={STRIP_H} />
            </clipPath>
            <clipPath id="strip-prism-clip">
              <path d={strip.prism} />
            </clipPath>
          </defs>
          <circle cx={strip.glow.x} cy={strip.glow.y} r={110} fill="url(#strip-glow)" />

          <g className="prism-beam">
            <g clipPath={intro ? "url(#strip-beam-clip)" : undefined}>
              <path d={strip.beam} stroke="#F4F2EC" strokeOpacity={0.62} strokeWidth={1.8} strokeLinecap="round" />
            </g>
          </g>

          <path d={strip.prism} fill="url(#strip-fill)" fillOpacity={0.92} />
          <g clipPath="url(#strip-prism-clip)">
            {strip.rays.map((ray, i) => (
              <path
                key={ray.stem}
                className="prism-inner"
                style={{ "--i": i } as React.CSSProperties}
                d={ray.inner}
                stroke={stemColor(ray.stem)}
                strokeWidth={2}
                strokeOpacity={0.5}
              />
            ))}
          </g>
          <path d={strip.prism} fill="none" stroke="#F4F2EC" strokeWidth={1.25} strokeLinejoin="round" />

          {strip.rays.map((ray, i) => (
            <g
              key={ray.stem}
              className={`prism-ray${live(ray.stem) ? " is-live" : ""}`}
              data-stem={ray.stem}
              style={{ "--i": i } as React.CSSProperties}
            >
              <path d={ray.bars} stroke={stemColor(ray.stem)} strokeWidth={1.6} strokeLinecap="round" />
              <circle cx={ray.dot.x} cy={ray.dot.y} r={DOT_R} fill={stemColor(ray.stem)} />
              <circle className="strip-ring-track" cx={ray.dot.x} cy={ray.dot.y} r={10} />
              <circle className="strip-ring" cx={ray.dot.x} cy={ray.dot.y} r={10} pathLength={1} />
            </g>
          ))}
        </svg>

        <button
          type="button"
          className={`strip-pill${playing ? " is-live" : ""}`}
          aria-pressed={playing}
          aria-label={playing ? "Pause the demo" : undefined}
          onClick={() => toggle(playing && source ? source : "mix")}
        >
          <svg className="prism-pill-glyph" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            {playing ? (
              <path d="M3.5 2.2v7.6M8.5 2.2v7.6" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" />
            ) : (
              <path d="M3 1.8 10 6 3 10.2Z" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" />
            )}
          </svg>
          <span>
            {playing && source ? (
              <span className="tb-mono strip-pill-now">
                {DEMO_LABEL[source].toUpperCase()} · <span ref={timeRef}>0:00 / 1:00</span>
              </span>
            ) : (
              "Listen to the demo"
            )}
          </span>
          {playing && (
            <span className="prism-pill-rail" aria-hidden="true">
              <span />
            </span>
          )}
        </button>

        {strip.rays.map((ray) => (
          <button
            key={ray.stem}
            type="button"
            className={`strip-dot${live(ray.stem) ? " is-live" : ""}`}
            style={{ left: ray.dot.x - 22, top: ray.dot.y - 22 }}
            aria-pressed={live(ray.stem)}
            aria-label={demoActionLabel(ray.stem, live(ray.stem))}
            onClick={() => toggle(ray.stem)}
          />
        ))}
      </div>
    </div>
  );
}
