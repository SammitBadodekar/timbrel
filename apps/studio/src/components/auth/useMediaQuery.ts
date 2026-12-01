import { useSyncExternalStore } from "react";

/** Live `matchMedia` result; correct on the first render, so no layout flash. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}

/**
 * Sign-in layouts (DESIGN-SPEC "Responsive pass" A). Keep in sync with the
 * media queries in auth.css.
 *  - phone (< 600): compact prism strip above the form
 *  - stacked (600–1023, tablet portrait): form on top, full hero below
 *  - side by side (≥ 1024): as on desktop, hero scaled down
 */
export const PHONE_QUERY = "(max-width: 599.98px)";
export const STACKED_QUERY = "(min-width: 600px) and (max-width: 1023.98px)";
