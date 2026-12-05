import type { StemKind } from "@core/stems";
import type { LoopRegion } from "@core/project";
import type {
  AllowanceError,
  BillingPeriod,
  PlanState,
  SeparationStatus,
  UsageLevel,
  WebSeparationStage,
  SongAnalysis,
  SeparationResult,
} from "@core/web";
export type {
  StemKind,
  SongAnalysis,
  PlanState,
  BillingPeriod,
  UsageLevel,
  AllowanceError,
};

/** `GET /api/me` (shared contract, IMPLEMENTATION-PLAN.md). */
export interface Me {
  user: { id: string; email: string; name: string; image: string | null };
  plan: PlanState;
  /** Server feature flags (absent on older APIs = all off). */
  features?: { linkImport: boolean };
}
export type SongStatus =
  | "awaiting_upload"
  | "uploaded"
  | "processing"
  | "ready"
  | "failed"
  /** Link import running in the background; becomes "uploaded". */
  | "importing"
  | "import_failed";
export interface SeparationSummary {
  id: string;
  status: SeparationStatus;
  stage: WebSeparationStage;
  progress: number;
  message: string | null;
  stems: StemKind[];
  /** Songs this job uses from the allowance: 1–6 stems = 1, 7–12 = 2. */
  credits: number;
  /** "canceled" when the user cancelled the split (it doesn't count); null otherwise. */
  errorCode?: "canceled" | null;
  createdAt: string;
}
/** Share of RMS energy per stem, summing to about 1 (null until separated). */
export type StemEnergy = Partial<Record<StemKind, number>>;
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
  /** Songs imported from a link. Optional: older payloads/mock state lack it. */
  source?: { provider: "spotify"; url: string } | null;
  /** Signed GET URL for uploaded or imported cover art. */
  artworkUrl?: string | null;
  stemEnergy?: StemEnergy | null;
  /** @deprecated use artworkUrl. */
  coverUrl?: string | null;
  /** Why the import failed, written for people (status "import_failed"). */
  importError?: string | null;
}
export interface StemMix {
  gain: number;
  muted: boolean;
  soloed: boolean;
  pan: number;
}
export interface ProjectState {
  mixer: Partial<Record<StemKind, StemMix>>;
  tempoKey: { tempoRatio: number; semitones: number };
  loops: LoopRegion[];
  beatGridOffsetSec: number;
}
export interface SongDetail {
  song: SongSummary;
  project: ProjectState;
  /** Null, or partial (bpm and beats only) while `analysisPending`. */
  analysis: SongAnalysis | null;
  /** Stems are ready; key, chords and sections are still being found. */
  analysisPending?: boolean;
  result: SeparationResult | null;
  files: {
    peaks: string;
    stems: Partial<Record<StemKind, { stream: string; flac: string }>>;
  } | null;
  /** Signed GET of the uploaded file: playable while the stems are made. */
  original?: { url: string; mime: string } | null;
}
export type ArtworkType = "image/jpeg" | "image/png" | "image/webp";
export interface NewSong {
  title: string;
  artist?: string;
  filename: string;
  size: number;
  mime: string;
  durationSec: number;
  /** Embedded cover art found in the file (≤ 2 MB). */
  artwork?: { contentType: ArtworkType; bytes: number };
}
export interface UploadResponse {
  song: SongSummary;
  upload: { url: string; headers: Record<string, string> };
  /**
   * Present when `artwork` was sent: PUT the image here with the declared
   * Content-Type, before `POST /songs/:id/uploaded` (which validates it).
   */
  artworkUploadUrl?: string;
}
export interface SeparateResponse {
  separation: SeparationSummary;
  /** The plan after this split; written into the `/me` cache. */
  plan: PlanState;
}
export interface CheckoutRequest {
  period: BillingPeriod;
  pendingSongId?: string;
  pendingStems?: StemKind[];
}
