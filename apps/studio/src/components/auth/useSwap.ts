import { useEffect, useRef, useState } from "react";

const SWAP_MS = 150;
const reducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * text-states-swap, driven from React: the shown value exits (up, blur, fade),
 * then the new value enters from below. Returns what to render now and the
 * phase class for the recipe (`.t-text-swap.is-exit` / `.is-enter-start`).
 * Under reduced motion the value jumps straight to the end state.
 */
export function useSwap<T>(value: T) {
  const [shown, setShown] = useState(value);
  const [phase, setPhase] = useState<"" | "is-exit" | "is-enter-start">("");
  const target = useRef(value);
  useEffect(() => {
    target.current = value;
    if (Object.is(value, shown)) return;
    if (reducedMotion()) {
      setShown(value);
      return;
    }
    setPhase("is-exit");
    const t = setTimeout(() => {
      setShown(target.current);
      setPhase("is-enter-start");
      // Two frames: commit the enter-start pose, then release it to transition.
      requestAnimationFrame(() => requestAnimationFrame(() => setPhase("")));
    }, SWAP_MS);
    return () => clearTimeout(t);
  }, [value, shown]);
  return { shown, phase };
}
