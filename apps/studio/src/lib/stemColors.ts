/**
 * "Colour means sound": every stem kind maps to one hue family. Children of a
 * family (kick, snare…) are tints of the parent hue. Never use these for
 * status, progress, credits, loop or meters.
 */
const FAMILY: Record<string, string> = {
  vocals: "var(--stem-vocals)",
  drums: "var(--stem-drums)",
  bass: "var(--stem-bass)",
  guitar: "var(--stem-guitar)",
  piano: "var(--stem-piano)",
  keys: "var(--stem-piano)",
  synth: "var(--stem-synth)",
  strings: "var(--stem-strings)",
  other: "var(--stem-other)",
};
const EXACT: Record<string, string> = {
  "lead-vocal": "#FF7A59",
  "back-vocal": "#FFA58C",
  "male-vocal": "#FF5A36",
  "female-vocal": "#FF9A7E",
  kick: "#2F6BFF",
  snare: "#5B8BFF",
  toms: "#7DA2FF",
  hh: "#9DB8FF",
  cymbals: "#BFD0FF",
  "lead-guitar": "#F2A100",
  "rhythm-guitar": "#FFD98A",
  "electric-guitar": "#FFD98A",
  "acoustic-guitar": "#F2A100",
  "digital-piano": "#3CC79F",
  organ: "#0F8A68",
};
const KEYWORDS: [RegExp, string][] = [
  [/vocal|voice|choir/, "vocals"],
  [/drum|kick|snare|tom|hh|hat|cymbal|ride|crash|percussion/, "drums"],
  [/bass/, "bass"],
  [/guitar|banjo|mandolin|ukulele/, "guitar"],
  [/piano|keys|organ|harpsichord|rhodes/, "piano"],
  [/synth|pad|lead/, "synth"],
  [/string|violin|viola|cello|harp|orchestra/, "strings"],
];
export function stemColor(kind: string): string {
  if (EXACT[kind]) return EXACT[kind];
  if (FAMILY[kind]) return FAMILY[kind];
  for (const [re, fam] of KEYWORDS) if (re.test(kind)) return FAMILY[fam]!;
  return FAMILY.other!;
}
