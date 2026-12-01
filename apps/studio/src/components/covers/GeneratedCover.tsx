import { useId, useMemo, type CSSProperties } from "react";
import { coverSpec, type CoverInput, type Shape } from "./generate";

function ShapeEl({ s }: { s: Shape }) {
  if (s.t === "circle")
    return (
      <circle
        cx={s.cx}
        cy={s.cy}
        r={s.r}
        style={{
          fill: s.fill ?? "none",
          stroke: s.stroke,
          strokeWidth: s.sw,
          opacity: s.o,
        }}
      />
    );
  if (s.t === "rect")
    return (
      <rect
        x={s.x}
        y={s.y}
        width={s.w}
        height={s.h}
        rx={s.rx}
        transform={s.rot ? `rotate(${s.rot[0]} ${s.rot[1]} ${s.rot[2]})` : undefined}
        style={{ fill: s.fill, opacity: s.o }}
      />
    );
  return <path d={s.d} style={{ fill: s.fill, opacity: s.o }} />;
}

/**
 * SVG cover generated from the song's stems (see generate.ts). Scales to its
 * box; decorative (the card names the song).
 */
export function GeneratedCover({
  className,
  style,
  ...input
}: CoverInput & { className?: string; style?: CSSProperties }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { id, stems, energy, bpm, sections, mono, family } = input;
  const spec = useMemo(
    () => coverSpec({ id, stems, energy, bpm, sections, mono, family }),
    [id, stems, energy, bpm, sections, mono, family],
  );
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 100 100"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
      data-cover-family={spec.family}
    >
      <defs>
        <radialGradient
          id={`${uid}l`}
          cx={spec.light[0]}
          cy={spec.light[1]}
          r="0.8"
        >
          <stop offset="0" stopColor="#fff" stopOpacity="0.11" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}v`} cx="0.5" cy="0.5" r="0.8">
          <stop offset={spec.family === "mono" ? 0.35 : 0.6} stopColor="#0B0B0A" stopOpacity="0" />
          <stop offset="1" stopColor="#0B0B0A" stopOpacity={spec.vignette} />
        </radialGradient>
      </defs>
      <rect width="100" height="100" style={{ fill: spec.ground }} />
      <g className="cv-art">
        {spec.shapes.map((s, i) => (
          <ShapeEl key={i} s={s} />
        ))}
      </g>
      <rect width="100" height="100" fill={`url(#${uid}l)`} />
      <path d={spec.grain} style={{ fill: "#fff", opacity: 0.09 }} />
      <rect width="100" height="100" fill={`url(#${uid}v)`} />
    </svg>
  );
}
