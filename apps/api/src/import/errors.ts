/**
 * Import failures carry a stable code plus a sentence the UI shows verbatim.
 * Raw yt-dlp/HTTP errors never reach users: `mapYtDlpError` turns stderr into
 * one of these and the caller logs the original server-side.
 */
export type ImportFailureCode =
  | "unsupported_link"
  | "not_a_track"
  | "not_found"
  | "no_match"
  | "too_long"
  | "too_large"
  | "age_restricted"
  | "region_blocked"
  | "video_unavailable"
  | "temporarily_unavailable"
  | "timeout"
  | "failed";

export const IMPORT_MESSAGES: Record<ImportFailureCode, string> = {
  unsupported_link: "Paste a Spotify song link.",
  not_a_track: "Paste a link to a single Spotify song.",
  not_found: "We couldn’t find that song on Spotify. Check the link.",
  no_match: "We couldn’t find a recording of this song to import.",
  too_long: "This song is longer than 10 minutes, so it can’t be imported.",
  too_large: "This recording is larger than 100 MB, so it can’t be imported.",
  age_restricted:
    "This song’s only recording is age-restricted, so it can’t be imported.",
  region_blocked: "This song isn’t available in our region.",
  video_unavailable: "The recording of this song is no longer available.",
  temporarily_unavailable:
    "Import is temporarily unavailable. Try again later, or upload the file.",
  timeout: "The import took too long. Try again.",
  failed: "We couldn’t import this song. Try again, or upload the file.",
};

export class ImportFailure extends Error {
  constructor(
    readonly code: ImportFailureCode,
    readonly userMessage: string = IMPORT_MESSAGES[code],
    /** Server-side detail for logs only. */
    readonly detail?: string,
  ) {
    super(`${code}: ${detail ?? userMessage}`);
  }
}

/** Ordered: the first match wins. Age before bot-check ("Sign in to confirm your age"). */
const PATTERNS: [RegExp, ImportFailureCode][] = [
  [/max-?filesize|larger than max/i, "too_large"],
  [/does not pass filter/i, "too_long"],
  [
    /confirm your age|age.?restricted|inappropriate for some users/i,
    "age_restricted",
  ],
  [
    /not a bot|sign in to confirm|cookies are no longer valid|HTTP Error 429|too many requests|rate.?limit|Precondition check failed|po.?token|n challenge|Requested format is not available|Unable to extract|ProxyError|Tunnel connection failed|cookies? file/i,
    "temporarily_unavailable",
  ],
  [
    /not available in your country|blocked it in your country|geo.?restrict|uploader has not made this video available/i,
    "region_blocked",
  ],
  [
    /video unavailable|private video|has been removed|no longer available|account associated with this video has been terminated|is not available|members.?only|premieres in|live event|this live/i,
    "video_unavailable",
  ],
];

/** Maps yt-dlp's stderr/stdout to a friendly failure. Unknown → "failed". */
export function mapYtDlpError(output: string): ImportFailure {
  for (const [pattern, code] of PATTERNS)
    if (pattern.test(output))
      return new ImportFailure(code, IMPORT_MESSAGES[code], output);
  return new ImportFailure("failed", IMPORT_MESSAGES.failed, output);
}

/** Anything thrown during an import, as a failure safe to show. */
export function toImportFailure(error: unknown): ImportFailure {
  if (error instanceof ImportFailure) return error;
  if (error instanceof Error && error.name === "TimeoutError")
    return new ImportFailure("timeout", IMPORT_MESSAGES.timeout, error.message);
  return new ImportFailure(
    "failed",
    IMPORT_MESSAGES.failed,
    error instanceof Error ? (error.stack ?? error.message) : String(error),
  );
}
