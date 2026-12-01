import { useLayoutEffect, useRef } from "react";

const reduced = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * FLIP reflow for the song grid: layout resolves first (React commits the new
 * order), then every surviving child animates transform from its old box.
 * New children rise in (opacity + 0.98 scale). Only transform/opacity animate.
 * `key` changes (filter, sort, search) are what trigger a reflow animation.
 */
export function useFlip(
  container: React.RefObject<HTMLElement | null>,
  key: string,
  duration = 300,
) {
  const rects = useRef(new Map<string, { left: number; top: number }>()),
    lastKey = useRef(key);
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const nodes = [...root.querySelectorAll<HTMLElement>(":scope > [data-flip]")];
    // Offsets relative to the (position: relative) grid survive page scroll.
    const next = new Map<string, { left: number; top: number }>();
    for (const n of nodes)
      next.set(n.dataset.flip!, { left: n.offsetLeft, top: n.offsetTop });
    if (lastKey.current !== key && !reduced()) {
      for (const n of nodes) {
        const before = rects.current.get(n.dataset.flip!),
          after = next.get(n.dataset.flip!)!;
        if (before) {
          const dx = before.left - after.left,
            dy = before.top - after.top;
          if (dx || dy)
            n.animate(
              [
                { transform: `translate(${dx}px, ${dy}px)` },
                { transform: "translate(0, 0)" },
              ],
              { duration, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
            );
        } else {
          n.animate(
            [
              { opacity: 0, transform: "scale(0.98)" },
              { opacity: 1, transform: "scale(1)" },
            ],
            { duration: 250, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          );
        }
      }
    }
    lastKey.current = key;
    rects.current = next;
  });
}
