/**
 * Stem-picker rules, derived from the shared catalog in @timbrel/core.
 * Nothing here invents instruments: families, split options and overlaps all
 * come from `parents` / `conflicts` in stem-catalog.json via `stemsOverlap`.
 * Only the row order and a few copy strings are picker-specific.
 */
import {
  MAX_MODAL_STEMS,
  MODAL_STEM_KINDS,
  STEM_CATALOG,
  STEM_KINDS,
  STEM_LABELS,
  stemsOverlap,
  type StemKind,
} from "@core/stems";
import { STEM_PRESETS, songsFor, type StemPreset } from "@core/web";

/** Rows follow the mixer's lane order: vocals, drums, bass, guitar, then keys. */
export const FAMILY_BASES: readonly StemKind[] = [
  "vocals",
  "drums",
  "bass",
  "guitar",
];
/** The "Keys" row (board 03b): piano, organ, synth. Everything else is a search away. */
export const MORE_ROW: readonly StemKind[] = ["piano", "organ", "synth"];
/** "60 instruments" in product copy counts the whole catalog, Other included. */
export const CATALOG_SIZE = STEM_KINDS.length;

export interface SplitOption {
  id: string;
  stems: StemKind[];
  /** "lead + backing" */
  name: string;
  /** "By role" */
  heading: string;
}
export interface Family {
  base: StemKind;
  label: string;
  /** Every catalog kind that sits inside this family (transitively). */
  descendants: StemKind[];
  /** Child sets that can replace the parent; mutually overlapping sets are separate options. */
  options: SplitOption[];
  verb: string;
}

const HEADINGS: Record<string, string> = {
  "lead + backing": "By role",
  "male + female": "By voice",
  "lead + rhythm": "By role",
  "acoustic + electric": "By type",
};
const VERBS: Partial<Record<StemKind, string>> = { drums: "Split the kit" };

/** "Lead vocals" → "lead" inside the Vocals family. */
export function shortName(kind: StemKind, base?: StemKind): string {
  let label = STEM_LABELS[kind].toLowerCase();
  if (base) {
    const word = STEM_LABELS[base].toLowerCase().replace(/s$/, "");
    const stripped = label.replace(new RegExp(`\\s*\\b${word}s?\\b`), "").trim();
    if (stripped) label = stripped;
  }
  return label;
}
export function joinNames(names: string[]): string {
  if (names.length <= 2) return names.join(" + ");
  return `${names.slice(0, -1).join(", ")} + ${names.at(-1)}`;
}
/** "lead guitar" + "rhythm guitar" → "lead and rhythm guitar". */
export function joinLabels(kinds: StemKind[]): string {
  const labels = kinds.map((k) => STEM_LABELS[k].toLowerCase());
  if (labels.length === 1) return labels[0]!;
  const tails = labels.map((l) => l.split(" ").at(-1));
  if (labels.length === 2 && tails[0] === tails[1] && labels.every((l) => l.includes(" ")))
    return `${labels[0]!.split(" ").slice(0, -1).join(" ")} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

function buildFamily(base: StemKind): Family {
  const descendants: StemKind[] = MODAL_STEM_KINDS.filter((k) =>
    STEM_CATALOG[k].parents.includes(base),
  );
  // Direct children only: skip kinds reached through another descendant.
  const children = descendants.filter(
    (k) =>
      !STEM_CATALOG[k].parents.some(
        (p) => p !== base && descendants.includes(p as StemKind),
      ),
  );
  // Greedy grouping: a child joins the first set it doesn't overlap with.
  const groups: StemKind[][] = [];
  for (const kind of children) {
    const group = groups.find((g) => g.every((k) => !stemsOverlap(k, kind)));
    if (group) group.push(kind);
    else groups.push([kind]);
  }
  const options = groups.map((stems) => {
    const name =
      stems.length === 1
        ? STEM_LABELS[stems[0]!].toLowerCase()
        : joinNames(stems.map((k) => shortName(k, base)));
    return {
      id: stems.join("+"),
      stems,
      name,
      heading:
        HEADINGS[name] ?? (stems.length > 2 ? "Every piece" : name),
    };
  });
  return {
    base,
    label: STEM_LABELS[base],
    descendants,
    options,
    verb: VERBS[base] ?? `Split ${STEM_LABELS[base].toLowerCase()}`,
  };
}
export const FAMILIES: Family[] = FAMILY_BASES.map(buildFamily);

export function inFamily(kind: StemKind, family: Family) {
  return kind === family.base || family.descendants.includes(kind);
}
const rowRank = (kind: StemKind) => {
  const family = FAMILIES.findIndex((f) => inFamily(kind, f));
  if (family >= 0) return family;
  const more = MORE_ROW.indexOf(kind);
  return more >= 0 ? FAMILIES.length : FAMILIES.length + 1;
};
const moreRank = (kind: StemKind) => {
  const i = MORE_ROW.indexOf(kind);
  return i >= 0 ? i : MORE_ROW.length;
};
/** Mixer order: by row, then the row's own order, then catalog order. */
export function sortStems(stems: readonly StemKind[]): StemKind[] {
  return [...stems].sort(
    (a, b) =>
      rowRank(a) - rowRank(b) ||
      moreRank(a) - moreRank(b) ||
      STEM_KINDS.indexOf(a) - STEM_KINDS.indexOf(b),
  );
}

// --- Selection operations (pure) -------------------------------------------------

export function overlapsOf(stems: readonly StemKind[], kind: StemKind) {
  return stems.filter((k) => k !== kind && stemsOverlap(k, kind));
}
/** Add `kind`, dropping anything it overlaps so no instrument is counted twice. */
export function replaceWith(stems: readonly StemKind[], kind: StemKind) {
  return [...stems.filter((k) => !stemsOverlap(k, kind)), kind];
}
export function applySplit(stems: readonly StemKind[], family: Family, option: SplitOption) {
  return [
    ...stems.filter((k) => !inFamily(k, family) && !option.stems.some((o) => stemsOverlap(o, k))),
    ...option.stems,
  ];
}
export function restoreFamily(stems: readonly StemKind[], family: Family) {
  return replaceWith(
    stems.filter((k) => !inFamily(k, family)),
    family.base,
  );
}

// --- Cost (allowance units: 1–6 stems = 1 song, 7–12 = 2; Other is free) --------

export function priceFor(count: number): number | null {
  return count >= 1 && count <= MAX_MODAL_STEMS ? songsFor(count) : null;
}
export const songs = (n: number) => `${n} ${n === 1 ? "song" : "songs"}`;
export const stemCount = (n: number) => `${n} ${n === 1 ? "stem" : "stems"}`;
/** The cost half of an action: "7 stems · 2 songs" (board 03b action grammar). */
export function consequence(current: number, next: number) {
  const price = priceFor(next);
  return {
    stems: stemCount(next),
    cost:
      price === null
        ? next > MAX_MODAL_STEMS
          ? `over the ${MAX_MODAL_STEMS}-stem limit`
          : "nothing selected"
        : songs(price),
    crossesTier: price !== null && price !== priceFor(current),
    allowed: price !== null,
  };
}

/** Visible chip label for a family's whole-instrument stem: "Full vocals", "Full kit", "Bass". */
export function fullLabel(family: Family) {
  if (!family.options.some((o) => o.stems.length > 1)) return family.label;
  return family.base === "drums" ? "Full kit" : `Full ${family.label.toLowerCase()}`;
}

// --- Presets ------------------------------------------------------------------------

const sameSet = (a: readonly StemKind[], b: readonly StemKind[]) =>
  a.length === b.length && a.every((k) => b.includes(k));
export function matchingPreset(stems: readonly StemKind[]): StemPreset | undefined {
  return STEM_PRESETS.find((p) => sameSet(p.stems, stems));
}
/**
 * One line naming a preset's parts, from its real stems (so it can't drift
 * from the catalog): "5 stems: two guitars, vocals, drums, bass, piano".
 * Siblings of one family collapse to a phrase; the rest keep preset order.
 */
export function presetSummary(stems: readonly StemKind[]) {
  const parts: string[] = [];
  const used = new Set<StemKind>();
  const has = (...k: StemKind[]) => k.every((x) => stems.includes(x));
  const take = (phrase: string, kinds: StemKind[]) => {
    parts.push(phrase);
    kinds.forEach((k) => used.add(k));
  };
  if (has("kick", "snare", "toms", "hh", "cymbals"))
    take("5-piece kit", ["kick", "snare", "toms", "hh", "cymbals"]);
  if (has("lead-vocal", "back-vocal")) take("lead + backing vocals", ["lead-vocal", "back-vocal"]);
  if (has("male-vocal", "female-vocal")) take("two voices", ["male-vocal", "female-vocal"]);
  const guitars = stems.filter((k) => /guitar/.test(k) && k !== "guitar");
  if (guitars.length >= 2) take("two guitars", guitars);
  const rest = stems.filter((k) => !used.has(k)).map((k) => STEM_LABELS[k].toLowerCase());
  return `${stemCount(stems.length)}: ${[...parts, ...rest].join(", ")}`;
}

/**
 * Thumbnail rows: the parts that make the preset different (stems the Band
 * preset doesn't have) are the heroes; Band's hero is its first stem.
 * At most 3 rows; heroes are drawn large, the rest at 30%.
 */
export function presetThumb(preset: StemPreset) {
  const band = STEM_PRESETS[0]!.stems;
  let heroes = preset.stems.filter((k) => !band.includes(k)).slice(0, 2);
  if (!heroes.length) heroes = preset.stems.slice(0, 1);
  const rest = preset.stems.filter((k) => !heroes.includes(k)).slice(0, 3 - heroes.length);
  return [
    ...heroes.map((kind) => ({ kind, hero: true })),
    ...rest.map((kind) => ({ kind, hero: false })),
  ];
}
