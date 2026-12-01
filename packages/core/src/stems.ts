import catalog from "./stem-catalog.json" with { type: "json" };

/** All supported stems; the mixer displays only the active project's selection. */
export type StemKind = keyof typeof catalog;
export const STEM_KINDS = Object.keys(catalog) as StemKind[];
export const LOCAL_STEM_KINDS: readonly StemKind[] = [
  "vocals",
  "drums",
  "bass",
  "guitar",
  "piano",
  "other",
];
export const MODAL_DEFAULT_STEMS: readonly StemKind[] = [
  "vocals",
  "drums",
  "bass",
  "acoustic-guitar",
  "electric-guitar",
  "piano",
];
export const MAX_MODAL_STEMS = 12;
export interface StemCatalogEntry {
  label: string;
  group: string;
  /** Mega 53 output head; null for the remainder and derived stems. */
  modelName: string | null;
  /** Broader categories that already contain this stem. */
  parents: readonly string[];
  /** Siblings that share audio with this stem (e.g. male vs lead vocals). */
  conflicts?: readonly string[];
  /** Second stage: a specialist model splits the `from` stem; `outputs` are summed. */
  refine?: { model: string; from: string; outputs: readonly string[] };
  /** Derived by adding these Mega 53 stems together. */
  sum?: readonly string[];
  /** Extra search terms for the instrument picker. */
  keywords?: readonly string[];
  /** Community model without a published benchmark; labelled in the picker. */
  beta?: boolean;
}
export const STEM_CATALOG: Record<StemKind, StemCatalogEntry> = catalog;
/** Every cloud-separable stem: Mega 53 heads plus derived stems. */
export const MODAL_STEM_KINDS = STEM_KINDS.filter((kind) => kind !== "other");

export function isStemKind(value: string): value is StemKind {
  return Object.hasOwn(catalog, value);
}

/** True for stems that run a second-stage model (slower, marked in the picker). */
export function isRefinedStem(kind: StemKind): boolean {
  return STEM_CATALOG[kind].refine !== undefined;
}

export function stemMatches(kind: StemKind, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const entry = STEM_CATALOG[kind];
  return [entry.label, ...(entry.keywords ?? [])].some((term) =>
    term.toLowerCase().includes(q),
  );
}

export function stemsOverlap(a: StemKind, b: StemKind): boolean {
  const left = STEM_CATALOG[a],
    right = STEM_CATALOG[b];
  return (
    a === b ||
    left.parents.includes(b) ||
    right.parents.includes(a) ||
    (left.conflicts ?? []).includes(b) ||
    (right.conflicts ?? []).includes(a)
  );
}

export function validateModalStems(value: unknown): StemKind[] {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > MAX_MODAL_STEMS
  )
    throw new Error(`Choose between 1 and ${MAX_MODAL_STEMS} instruments.`);
  const stems: StemKind[] = [];
  for (const kind of value) {
    if (typeof kind !== "string" || !isStemKind(kind) || kind === "other")
      throw new Error("Unknown separation instrument.");
    const overlap = stems.find((previous) => stemsOverlap(previous, kind));
    if (overlap)
      throw new Error(
        `${STEM_CATALOG[overlap].label} overlaps with ${STEM_CATALOG[kind].label}.`,
      );
    stems.push(kind);
  }
  return STEM_KINDS.filter((kind) => stems.includes(kind));
}

export const STEM_LABELS = Object.fromEntries(
  STEM_KINDS.map((kind) => [kind, catalog[kind].label]),
) as Record<StemKind, string>;
const groupColors: Record<string, [string, string]> = {
  Vocals: ["#e8446d", "#fde3ea"],
  Rhythm: ["#e08a00", "#feefd6"],
  "Guitars & plucked": ["#0da678", "#d3f6e3"],
  Keys: ["#0d9bdc", "#cce7ff"],
  Strings: ["#a667a4", "#f3e5f2"],
  "Winds & brass": ["#bd7045", "#f8e6da"],
  "Tuned percussion": ["#6c84a5", "#e5edf7"],
  Remainder: ["#8a919c", "#eceef1"],
};
export const STEM_COLORS = Object.fromEntries(
  STEM_KINDS.map((kind) => [kind, groupColors[catalog[kind].group]![0]]),
) as Record<StemKind, string>;
export const STEM_WASH = Object.fromEntries(
  STEM_KINDS.map((kind) => [kind, groupColors[catalog[kind].group]![1]]),
) as Record<StemKind, string>;
STEM_COLORS.bass = "#7c5cff";
STEM_WASH.bass = "#f1e6ff";
STEM_COLORS["electric-guitar"] = "#167b98";
STEM_WASH["electric-guitar"] = "#dceff4";
