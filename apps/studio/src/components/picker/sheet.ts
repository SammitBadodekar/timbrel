import {
  useCallback,
  useRef,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from "react";

/** Phone layout: the picker and its split menus become bottom sheets. Keep in
 * sync with the `max-width: 640px` blocks in picker.css. */
export const PHONE_QUERY = "(max-width: 640px)";

export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Drag-to-dismiss for a bottom sheet's handle. The sheet follows the finger
 * through the `translate` property (its open/close keyframes own `transform`,
 * so the two compose): past ~30% of its height, or on a quick flick, it asks
 * to close and the 200 ms close keyframes carry on from where the finger let
 * go; otherwise it springs back over 200 ms, smooth-out.
 */
export function useSheetDrag(onDismiss: () => void, enabled = true) {
  const drag = useRef<{
    id: number;
    start: number;
    offset: number;
    last: number;
    at: number;
    velocity: number;
    sheet: HTMLElement;
  } | null>(null);

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (!enabled || e.button !== 0) return;
    const sheet = e.currentTarget.closest<HTMLElement>(
      '[data-slot="dialog-content"]',
    );
    if (!sheet) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      id: e.pointerId,
      start: e.clientY,
      offset: 0,
      last: e.clientY,
      at: e.timeStamp,
      velocity: 0,
      sheet,
    };
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dy = e.clientY - d.start;
    // Downward follows 1:1; upward resists and stops after 12 px.
    d.offset = dy >= 0 ? dy : Math.max(dy / 4, -12);
    const dt = e.timeStamp - d.at;
    if (dt > 0) d.velocity = (e.clientY - d.last) / dt;
    d.last = e.clientY;
    d.at = e.timeStamp;
    d.sheet.style.translate = `0 ${d.offset}px`;
  };
  const end = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const far = d.offset > Math.min(160, d.sheet.offsetHeight * 0.3);
    const flick = d.velocity > 0.5 && d.offset > 16;
    if (e.type === "pointerup" && (far || flick)) {
      onDismiss();
      return;
    }
    if (d.offset !== 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches)
      d.sheet.animate(
        [{ translate: `0 ${d.offset}px` }, { translate: "0 0" }],
        { duration: 200, easing: EASE },
      );
    d.sheet.style.translate = "";
  };
  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: end,
    onPointerCancel: end,
  };
}
