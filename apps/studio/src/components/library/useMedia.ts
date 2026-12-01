import { useSyncExternalStore } from "react";

/** Breakpoints shared with library.css (keep in sync). */
export const PHONE = "(max-width: 639px)";
export const RAIL = "(min-width: 640px) and (max-width: 1099px)";

/** Live `matchMedia` result; used only where CSS can't decide (menu sides). */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
