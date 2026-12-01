import { useEffect, useState } from "react";

/**
 * The compact designs are phones, and a phone gets a finger, not an arrow.
 * Matches the stage's own compact switch (its host under 600px wide, which on
 * this page is a viewport under 632px).
 */
export function useTouch() {
  const query = "(max-width: 631px)";
  const [touch, setTouch] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setTouch(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return touch;
}
