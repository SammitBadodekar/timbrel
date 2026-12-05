import type {
  LoopRegion,
  StemKind,
  SongAnalysis,
  SeparationResult,
  SeparationStatus,
  WebSeparationStage,
} from "@timbrel/core";
export interface ProjectState {
  mixer: Partial<
    Record<
      StemKind,
      { gain: number; muted: boolean; soloed: boolean; pan: number }
    >
  >;
  tempoKey: { tempoRatio: number; semitones: number };
  loops: LoopRegion[];
  beatGridOffsetSec: number;
}
export const defaultProject = (): ProjectState => ({
  mixer: {},
  tempoKey: { tempoRatio: 1, semitones: 0 },
  loops: [],
  beatGridOffsetSec: 0,
});
export type SongStatus =
  | "awaiting_upload"
  | "uploaded"
  | "processing"
  | "ready"
  | "failed"
  /** Link import: downloading in the background; becomes "uploaded". */
  | "importing"
  | "import_failed";
export type SongSourceProvider = "spotify";
export type SeparationPlan = "credits" | "free" | "pro";
export type SeparationErrorCode = "canceled";
export interface SeparationSummary {
  id: string;
  status: SeparationStatus;
  stage: WebSeparationStage;
  progress: number;
  message: string | null;
  /** "canceled" when the user cancelled the job; null otherwise. */
  errorCode: SeparationErrorCode | null;
  stems: StemKind[];
  credits: number;
  createdAt: string;
}
export interface SongSummary {
  id: string;
  title: string;
  artist: string | null;
  durationSec: number | null;
  status: SongStatus;
  createdAt: string;
  bpm: number | null;
  key: string | null;
  stems: StemKind[];
  job: SeparationSummary | null;
  /** Set for songs imported from a link. */
  source: { provider: SongSourceProvider; url: string } | null;
  coverUrl: string | null;
  /** Signed GET URL for the song's artwork (uploaded or saved from Spotify). */
  artworkUrl: string | null;
  /** Each stem's share of RMS energy (sums to ~1); null until a split is done. */
  stemEnergy: Partial<Record<StemKind, number>> | null;
  /** Why a link import failed (shown verbatim); null otherwise. */
  importError: string | null;
}
export interface SongDetail {
  song: SongSummary;
  project: ProjectState;
  /** Null, or partial (bpm/beats only) while `analysisPending`. */
  analysis: SongAnalysis | null;
  /** Stems are ready but key/chords/sections are still being found. */
  analysisPending: boolean;
  result: SeparationResult | null;
  files: {
    peaks: string;
    stems: Partial<Record<StemKind, { stream: string; flac: string }>>;
  } | null;
  /** Signed GET (1 h) of the uploaded file; null until it is in R2. */
  original: { url: string; mime: string } | null;
}
