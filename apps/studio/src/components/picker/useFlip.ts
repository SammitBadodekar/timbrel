import { useLayoutEffect, useRef, type RefObject } from "react";

const reduced = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * FLIP for chips inside `root` marked with `data-flip`. Layout resolves first
 * (React commits), then moved chips glide from their old box (transform only)
 * and new ones grow in with a 40 ms stagger. 210 ms each, smooth-out (spec 05 · Split a stem).
 */
export function useFlip(root: RefObject<HTMLElement | null>, key: unknown) {
  const boxes = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const origin = node.getBoundingClientRect();
    const next = new Map<string, { x: number; y: number }>();
    const items = node.querySelectorAll<HTMLElement>("[data-flip]");
    const animate = boxes.current.size > 0 && !reduced();
    let born = 0;
    items.forEach((el) => {
      const id = el.dataset.flip!,
        r = el.getBoundingClientRect(),
        box = { x: r.left - origin.left, y: r.top - origin.top };
      next.set(id, box);
      if (!animate) return;
      const old = boxes.current.get(id);
      if (old) {
        const dx = old.x - box.x,
          dy = old.y - box.y;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)
          el.animate(
            [
              { transform: `translate(${dx}px, ${dy}px)` },
              { transform: "translate(0, 0)" },
            ],
            { duration: 210, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          );
      } else {
        el.animate(
          [
            { transform: "scale(0.86)", opacity: 0, filter: "blur(2px)" },
            { transform: "scale(1)", opacity: 1, filter: "blur(0)" },
          ],
          {
            duration: 210,
            delay: Math.min(born++, 6) * 40,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "backwards",
          },
        );
      }
    });
    boxes.current = next;
  }, [root, key]);
}
