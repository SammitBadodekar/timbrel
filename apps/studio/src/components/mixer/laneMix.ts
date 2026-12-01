/** One lane's mix state and setters, shared by the lane header and lane sheet. */
import { STEM_LABELS, type StemKind } from "@core/stems";
import { useStudioStore } from "../../store/studioStore";
import { hue } from "../picker/hue";
import { gainToPos } from "./music";

const defaultMix = { gain: 1, muted: false, soloed: false, pan: 0 };
export type LaneMix = typeof defaultMix;

export function useLaneMix(kind: StemKind) {
  const mix = useStudioStore((s) => s.project.mixer[kind]) || defaultMix;
  const label = STEM_LABELS[kind] || kind;
  const update = (patch: Partial<LaneMix>) =>
    useStudioStore.getState().setMix(kind, patch);
  const pan =
    Math.abs(mix.pan) < 0.01
      ? "C"
      : `${mix.pan < 0 ? "L" : "R"}${Math.round(Math.abs(mix.pan) * 100)}`;
  return { mix, label, hue: hue(kind), update, pos: gainToPos(mix.gain), pan };
}
