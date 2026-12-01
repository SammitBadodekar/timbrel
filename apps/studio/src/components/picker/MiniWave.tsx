/** Deterministic mini waveform (seeded), used for the source chip and preset thumbs. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function seededBars(seed: string, count: number) {
  let s = hash(seed) || 1;
  const rand = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const bars: number[] = [];
  let env = 0.6;
  for (let i = 0; i < count; i++) {
    env += (rand() - 0.5) * 0.35;
    env = Math.min(1, Math.max(0.35, env));
    bars.push(Math.max(0.12, env * (0.45 + rand() * 0.55)));
  }
  return bars;
}

export function MiniWave({
  seed,
  bars = 48,
  width,
  height,
  color = "currentColor",
  opacity = 1,
  barWidth = 2,
  className,
}: {
  seed: string;
  bars?: number;
  width: number;
  height: number;
  color?: string;
  opacity?: number;
  barWidth?: number;
  className?: string;
}) {
  const values = seededBars(seed, bars),
    step = width / bars;
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      style={{ color, opacity }}
    >
      {values.map((v, i) => {
        const h = Math.max(1, v * height);
        return (
          <rect
            key={i}
            x={i * step + (step - barWidth) / 2}
            y={(height - h) / 2}
            width={barWidth}
            height={h}
            rx={barWidth / 2}
            fill="currentColor"
          />
        );
      })}
    </svg>
  );
}
