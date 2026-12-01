/**
 * Which mixer layout fits the viewport. One source of truth for the markup
 * (what renders where); mixer.css keys its rules off `data-layout` on
 * `.mx-root`, so CSS and React never disagree at a breakpoint.
 *
 * - desktop   > 1240 px: the boards, unchanged.
 * - compact   600–1240 px (tablet portrait, tablet landscape, small laptop):
 *             desktop structure, Zoom + Share in the ⋯ menu, two-row
 *             transport when the panel is narrow, no meter.
 * - phone     < 600 px: compact top bar, chip row, 96 px lane headers with a
 *             lane sheet, two-row transport with a Practice sheet.
 * - landscape a phone on its side (≤ 500 px tall): lanes and transport only.
 */
import { useSyncExternalStore } from "react";
import { STEM_LABELS, type StemKind } from "@core/stems";

export type MixerLayout = "desktop" | "compact" | "phone" | "landscape";

const QUERIES: [MixerLayout, string][] = [
  ["landscape", "(orientation: landscape) and (max-height: 500px) and (max-width: 1000px)"],
  ["phone", "(max-width: 599px)"],
  ["compact", "(max-width: 1240px)"],
];

const lists = () =>
  QUERIES.map(([layout, q]) => [layout, window.matchMedia(q)] as const);

function read(): MixerLayout {
  if (typeof window === "undefined") return "desktop";
  for (const [layout, mql] of lists()) if (mql.matches) return layout;
  return "desktop";
}

function subscribe(onChange: () => void) {
  const all = lists().map(([, mql]) => mql);
  all.forEach((mql) => mql.addEventListener("change", onChange));
  return () => all.forEach((mql) => mql.removeEventListener("change", onChange));
}

export function useMixerLayout(): MixerLayout {
  return useSyncExternalStore(subscribe, read, () => "desktop");
}

/** Phone and landscape phone: lane sheet, Practice sheet, windowed zoom. */
export const isSmall = (layout: MixerLayout) =>
  layout === "phone" || layout === "landscape";

/** Bars shown by the windowed zoom on phones. */
export const WINDOW_BARS = 16;

const SHORT: Partial<Record<StemKind, string>> = {
  "acoustic-guitar": "Ac. guitar",
  "electric-guitar": "El. guitar",
  "lead-vocal": "Lead vox",
  "back-vocal": "Backing vox",
  "male-vocal": "Male vox",
  "female-vocal": "Female vox",
  "double-bass": "Dbl bass",
  "lead-guitar": "Lead gtr",
  "rhythm-guitar": "Rhythm gtr",
  "digital-piano": "Dig. piano",
  bowed_strings: "Bowed str.",
  "french-horn": "Fr. horn",
  glockenspiel: "Glock",
  harpsichord: "Harpsi.",
  percussion: "Perc.",
  tambourine: "Tamb.",
  "wind-chimes": "Chimes",
};

/** A lane name that fits a 96 px phone header (~10 characters). */
export function shortStemName(kind: StemKind) {
  return SHORT[kind] || STEM_LABELS[kind] || kind;
}
