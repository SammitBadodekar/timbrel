import { stemColor } from "../../lib/stemColors";

/**
 * Stem hue for the picker and mixer. Token T1 (FIXES-r12): the rhythm/second
 * guitar is #FFD98A (was #FFC24D). Until lib/stemColors.ts (agent B) carries
 * it, apply it here so the picker chips, meter, mixer lane, dot and slider agree.
 */
const GUITAR_2 = "#FFD98A";
export function hue(kind: string): string {
  if (kind === "rhythm-guitar" || kind === "electric-guitar") return GUITAR_2;
  return stemColor(kind);
}
