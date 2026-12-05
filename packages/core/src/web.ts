/**
 * Shared contracts for the hosted product (apps/studio + apps/api + the Modal
 * web job in cloud/). Pricing and presets live here so the SPA can show the
 * exact cost the API will charge.
 */
import type { StemKind } from "./stems.js";

// --- Credits ----------------------------------------------------------------

/** Longest song the GPU job accepts (mirrors cloud/contracts.py). */
export const MAX_SONG_SECONDS = 600;
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

/** Credits charged for one separation: 1–6 stems = 1, 7–12 = 2. */
export function creditsFor(stemCount: number): number {
  if (!Number.isInteger(stemCount) || stemCount < 1 || stemCount > 12)
    throw new Error("Choose between 1 and 12 instruments.");
  return stemCount <= 6 ? 1 : 2;
}

// --- Subscription (one plan, two billing periods) ----------------------------
// Founder pricing (2026-12-01): free = one song; Timbrel Pro billed $4.99/month
// or $24.99/year (yearly preselected). Same month-to-month allowance on both,
// refilling every month with no rollover. Never show exact allowance numbers.

export type BillingPeriod = "yearly" | "monthly";

/** Allowance units a separation uses: 1–6 stems = 1 song, 7–12 = 2. "Other" is free. */
export const songsFor = creditsFor;

export const PLAN_PRICES: Record<BillingPeriod, { cents: number; label: string }> = {
  yearly: { cents: 2499, label: "$24.99 / year" },
  monthly: { cents: 499, label: "$4.99 / month" },
};

/** Vague usage level shown in the UI instead of numbers. */
export type UsageLevel = "plenty" | "low" | "out";

export interface PlanState {
  tier: "free" | "pro";
  period: BillingPeriod | null;
  /** active, canceling (ends at period end), past_due (payment problem), or null on free. */
  status: "active" | "canceling" | "past_due" | null;
  /** When the current allowance month refills (Pro) — ISO string. */
  refillsAt: string | null;
  /** When a canceling plan ends, or the next renewal date — ISO string. */
  periodEndsAt: string | null;
  usage: {
    /** 0..1 share of this month's allowance used (Pro) or of the free song (Free). */
    fraction: number;
    level: UsageLevel;
  };
  /** Free tier only: whether the one free song is still available. */
  freeSongAvailable: boolean;
}

/** 402 error codes the separation endpoint can return. */
export type AllowanceError = "plan_required" | "allowance_exhausted";

/** @deprecated credit packs were replaced by the subscription. */
export interface CreditPack {
  id: string;
  credits: number;
  /** Display price in USD cents; the Dodo product is the source of truth. */
  priceCents: number;
  label: string;
}

// --- Stem presets -------------------------------------------------------------

export interface StemPreset {
  id: string;
  label: string;
  description: string;
  stems: StemKind[];
}

export const STEM_PRESETS: readonly StemPreset[] = [
  {
    id: "band",
    label: "Band",
    description: "Vocals, drums, bass, guitar, piano",
    stems: ["vocals", "drums", "bass", "guitar", "piano"],
  },
  {
    id: "guitarist",
    label: "Guitarist",
    description: "Acoustic and electric guitar on their own tracks",
    stems: [
      "vocals",
      "drums",
      "bass",
      "acoustic-guitar",
      "electric-guitar",
      "piano",
    ],
  },
  {
    id: "vocalist",
    label: "Vocalist",
    description: "Lead and backing vocals split apart",
    stems: ["lead-vocal", "back-vocal", "drums", "bass", "guitar", "piano"],
  },
  {
    id: "drummer",
    label: "Drummer",
    description: "The full kit: kick, snare, toms, hi-hat and cymbals",
    stems: [
      "vocals",
      "kick",
      "snare",
      "toms",
      "hh",
      "cymbals",
      "bass",
      "guitar",
      "piano",
    ],
  },
  {
    id: "duet",
    label: "Duet",
    description: "Male and female voices on their own tracks",
    stems: ["male-vocal", "female-vocal", "drums", "bass", "guitar", "piano"],
  },
];

// --- Analysis (written by cloud/analysis.py) ---------------------------------

export interface TimedLabel {
  startSec: number;
  endSec: number;
  label: string;
}

export interface SongAnalysis {
  version: 1;
  bpm: number | null;
  /** e.g. "A minor". */
  key: string | null;
  beatTimes: number[];
  downbeatTimes: number[];
  /** Chord symbols such as "C", "Am", "G7", "Fmaj7", "Bdim", "Dsus4"; "N" = no chord. */
  chords: TimedLabel[];
  /** Structural sections labelled "A", "B", … by similarity. */
  sections: TimedLabel[];
}

// --- Separation lifecycle -----------------------------------------------------

export type SeparationStatus = "queued" | "running" | "done" | "error";
export type WebSeparationStage =
  | "queued"
  | "downloading"
  | "separating"
  | "encoding"
  | "analysing"
  | "uploading";

/** Manifest written to R2 as `<prefix>/result.json` and posted to the API. */
export interface SeparationResult {
  version: 1;
  model: string;
  durationSec: number;
  sampleRate: number;
  mixGain: number;
  /** Includes the derived "other" remainder. */
  stems: StemKind[];
  processingSeconds: number;
}

/**
 * Body of an HMAC-signed callback from the Modal web job.
 *
 * Stems before analysis: `done` makes the stems playable right away. With
 * `analysisPending: true` its `analysis` is null or partial (bpm and beat/
 * downbeat times only; key, chords and sections empty), and a later
 * `analysis` callback (sent only after `done` was acknowledged, retried like
 * `done`, idempotent) carries the full analysis that replaces it.
 */
export type ModalCallback =
  | {
      type: "progress";
      stage: WebSeparationStage;
      progress: number;
      message: string;
    }
  | {
      type: "done";
      result: SeparationResult;
      analysis: SongAnalysis | null;
      analysisPending?: boolean;
    }
  | { type: "analysis"; analysis: SongAnalysis }
  | { type: "error"; message: string };

/** R2 layout for one separation's outputs. */
export const outputKeys = (prefix: string, kind: StemKind) => ({
  stream: `${prefix}/stream/${kind}.webm`,
  flac: `${prefix}/flac/${kind}.flac`,
});

// --- Chords --------------------------------------------------------------------

const SHARPS = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

function pitchIndex(name: string): number {
  const i = SHARPS.indexOf(name);
  return i >= 0 ? i : FLATS.indexOf(name);
}

/** Transpose a chord symbol ("F#m7", "Bb", "N") by whole semitones. */
export function transposeChord(
  chord: string,
  semitones: number,
  preferFlats = false,
): string {
  const match = /^([A-G][#b]?)(.*)$/.exec(chord);
  if (!match || semitones === 0) return chord;
  const index = pitchIndex(match[1]!);
  if (index < 0) return chord;
  const names = preferFlats ? FLATS : SHARPS;
  return names[(((index + semitones) % 12) + 12) % 12]! + match[2];
}
