import { useLayoutEffect, useRef } from "react";
/** Purchase-only reel. Routine balance changes use NumberPop instead. */
export function SpinningCounter({ value }: { value: number }) {
  const node = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const strips = node.current?.querySelectorAll<HTMLElement>(".t-reel-strip");
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    strips?.forEach((strip, i) => {
      strip.style.transition = "none";
      strip.style.transform = "translateY(0)";
      void strip.offsetWidth;
      strip.style.transition = reduced
        ? "none"
        : `transform var(--reel-dur) var(--reel-ease) ${i * 90}ms`;
      strip.style.transform = `translateY(calc(-${strip.dataset.target} * var(--reel-cell)))`;
    });
  }, [value]);
  return (
    <span ref={node} className="t-reel font-mono" aria-label={String(value)}>
      {[...String(value)].map((digit, i) => (
        <span className="t-reel-col" key={i} aria-hidden="true">
          <span className="t-reel-strip" data-target={30 + Number(digit)}>
            {Array.from({ length: 40 }, (_, n) => (
              <span key={n} className="t-reel-digit">
                {n % 10}
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}
