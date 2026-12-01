import { useRef } from "react";

/**
 * Drag handle for dialogs that become bottom sheets on phone (library.css
 * hides it above 640 px). Dragging the handle down moves the sheet with the
 * finger; past 80 px (or a quick flick) it dismisses, otherwise it springs
 * back. Uses the `translate` property so it composes with the sheet's
 * transform-based enter/exit keyframes.
 */
export function SheetHandle({ onDismiss }: { onDismiss: () => void }) {
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const sheet = (el: HTMLElement) =>
    el.closest<HTMLElement>("[data-slot=dialog-content]");
  return (
    <div
      className="tb-sheet-handle"
      aria-hidden="true"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, t: performance.now(), dy: 0 };
        const s = sheet(e.currentTarget);
        if (s) s.style.transition = "none";
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        const s = sheet(e.currentTarget);
        if (!d || !s) return;
        // Resist upward drags; follow downward ones 1:1.
        const raw = e.clientY - d.y;
        d.dy = raw > 0 ? raw : raw / 6;
        s.style.translate = `0 ${d.dy}px`;
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        const s = sheet(e.currentTarget);
        drag.current = null;
        if (!d || !s) return;
        const velocity = d.dy / Math.max(1, performance.now() - d.t);
        if (d.dy > 80 || (d.dy > 16 && velocity > 0.5)) {
          onDismiss();
          return;
        }
        s.style.transition = "translate 200ms cubic-bezier(0.22, 1, 0.36, 1)";
        s.style.translate = "";
      }}
      onPointerCancel={(e) => {
        drag.current = null;
        const s = sheet(e.currentTarget);
        if (s) s.style.translate = "";
      }}
    >
      <span />
    </div>
  );
}
