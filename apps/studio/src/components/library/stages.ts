/**
 * Maps the worker's real progress reports onto the Library's 5-stage rail.
 *
 * The worker reports `stage` ∈ queued|downloading|separating|encoding|
 * analysing|uploading with an overall `progress` and a human `message`.
 * There is no separate "refining" stage: the refiners (drum kit, lead/rhythm,
 * male/female) report under `separating` with a message such as
 * "Splitting the drum kit" (cloud/engine.py REFINE_MESSAGES), so Refine is
 * detected from that message. The API reports no ETA, so headlines are the
 * stage text only (spec: "otherwise stage text only").
 */
import type { SongSummary } from "../../lib/api-types";

export const RAIL = ["Upload", "Separate", "Refine", "Encode", "Analyse"] as const;

/** Overall-progress window each rail segment covers (cloud/web_job.py). */
const WINDOWS: [number, number][] = [
  [0, 0.12],
  [0.12, 0.52],
  [0.52, 0.63],
  [0.63, 0.85],
  [0.85, 1],
];

const REFINE = /refin|splitting the drum|lead and rhythm|male and female/i;

export interface JobView {
  queued: boolean;
  /** Active rail segment 0..4. */
  index: number;
  /** Fill of the active segment 0..1. */
  fill: number;
  headline: string;
  /** Stem kinds the refiner is working on right now (for chip spinners). */
  refining: string[];
}

export function jobView(song: SongSummary, upload?: number): JobView {
  if (upload !== undefined)
    return {
      queued: false,
      index: 0,
      fill: Math.max(0.08, upload),
      headline: "Uploading your song",
      refining: [],
    };
  const job = song.job,
    stage = job?.stage || "queued",
    message = job?.message || "",
    p = job?.progress || 0;
  if (stage === "queued")
    return { queued: true, index: 0, fill: 0, headline: "Queued", refining: [] };
  const refining = stage === "separating" && REFINE.test(message);
  const index =
    stage === "downloading"
      ? 0
      : stage === "separating"
        ? refining
          ? 2
          : 1
        : stage === "encoding"
          ? 3
          : 4;
  const [a, b] = WINDOWS[index]!;
  const fill = Math.min(0.92, Math.max(0.12, (p - a) / (b - a)));
  const headline = refining
    ? refineHeadline(message)
    : (
        {
          downloading: "Getting your song ready",
          separating: "Separating stems",
          encoding: "Encoding stems",
          analysing: "Finding beats, chords and sections",
          uploading: "Putting your stems in the studio",
        } as Record<string, string>
      )[stage] || "Working";
  return {
    queued: false,
    index,
    fill,
    headline,
    refining: refining ? refinedFamily(message) : [],
  };
}

function refinedFamily(message: string): string[] {
  if (/drum/i.test(message)) return ["drums"];
  if (/guitar/i.test(message)) return ["guitar"];
  if (/voice|vocal/i.test(message)) return ["vocals"];
  return [];
}
function refineHeadline(message: string) {
  if (/drum/i.test(message)) return "Refining drums";
  if (/guitar/i.test(message)) return "Refining guitars";
  if (/voice|vocal/i.test(message)) return "Refining vocals";
  return "Refining stems";
}

/** Overall 0..1 progress used for the accessible progressbar value. */
export function overallProgress(song: SongSummary, upload?: number) {
  if (song.status === "ready") return 1;
  if (upload !== undefined) return upload * 0.15;
  if (song.status === "processing") return 0.15 + (song.job?.progress || 0) * 0.85;
  return 0;
}
