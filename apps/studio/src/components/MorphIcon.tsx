import { useLayoutEffect, useRef } from "react";
import { useClock } from "../lib/animation";
type Shape = "play" | "pause" | "plus" | "close" | "back";
type Line = [number, number, number, number, number];
const geometry: Record<Shape, Line[]> = {
  play: [
    [4, 2, 12, 7, 1],
    [12, 7, 4, 12, 1],
    [4, 12, 4, 2, 1],
  ],
  pause: [
    [4, 3, 4, 11, 1],
    [10, 3, 10, 11, 1],
    [7, 7, 7, 7, 0],
  ],
  plus: [
    [7, 2, 7, 12, 1],
    [2, 7, 12, 7, 1],
    [7, 7, 7, 7, 0],
  ],
  close: [
    [7, 2, 7, 12, 1],
    [2, 7, 12, 7, 1],
    [7, 7, 7, 7, 0],
  ],
  back: [
    [9, 3, 5, 7, 1],
    [5, 7, 9, 11, 1],
    [7, 7, 7, 7, 0],
  ],
};
const attributes = ["x1", "y1", "x2", "y2", "opacity"];
/** Evaluate the shared smooth-out cubic-bezier (0.22, 1, 0.36, 1). */
function ease(x: number) {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 12; i++) {
    const t = (lo + hi) / 2,
      u = 1 - t,
      at = 3 * u * u * t * 0.22 + 3 * u * t * t * 0.36 + t * t * t;
    if (at < x) lo = t;
    else hi = t;
  }
  return 1 - (1 - (lo + hi) / 2) ** 3;
}
/** Exactly three SVG lines. Coordinate morphs share the studio's one rAF;
 * plus/close rotates the same shape. Hidden lines collapse to its center. */
export function MorphIcon({ shape }: { shape: Shape }) {
  const node = useRef<SVGSVGElement>(null),
    initial = useRef(geometry[shape]);
  const current = useRef(initial.current.map((line) => [...line] as Line));
  const morph = useRef<{ from: Line[]; to: Line[]; started: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      current.current = geometry[shape];
      node.current
        ?.querySelectorAll("line")
        .forEach((line, i) =>
          attributes.forEach((attr, j) =>
            line.setAttribute(attr, String(geometry[shape]![i]![j])),
          ),
        );
      morph.current = null;
    } else
      morph.current = {
        from: current.current.map((line) => [...line] as Line),
        to: geometry[shape],
        started: performance.now(),
      };
  }, [shape]);
  useClock(() => {
    const transition = morph.current;
    if (!transition) return;
    const fraction = Math.min(
        1,
        (performance.now() - transition.started) / 250,
      ),
      value = ease(fraction);
    node.current?.querySelectorAll("line").forEach((line, i) =>
      attributes.forEach((attr, j) => {
        const n =
          transition.from[i]![j]! +
          (transition.to[i]![j]! - transition.from[i]![j]!) * value;
        current.current[i]![j] = n;
        line.setAttribute(attr, String(n));
      }),
    );
    if (fraction === 1) morph.current = null;
  });
  return (
    <svg
      ref={node}
      width="18"
      height="18"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
      className="morph-icon"
      style={{ transform: shape === "close" ? "rotate(45deg)" : undefined }}
    >
      {initial.current.map((line, i) => (
        <line
          key={i}
          x1={line[0]}
          y1={line[1]}
          x2={line[2]}
          y2={line[3]}
          opacity={line[4]}
        />
      ))}
    </svg>
  );
}
