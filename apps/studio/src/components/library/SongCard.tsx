import { forwardRef } from "react";
import { Link } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowRight,
  CircleDashed,
  MoreHorizontal,
  RotateCw,
  Trash2,
} from "lucide-react";
import type { SongSummary } from "../../lib/api-types";
import { formatTime } from "../../lib/format";
import { stemColor } from "../../lib/stemColors";
import { ChordName } from "../brand/ChordName";
import { SongCover } from "../covers/SongCover";
import { byMixerOrder, type CoverFamily } from "../covers/generate";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { coverTransitionName } from "./JobCard";

/** "E♭ major" → "E♭ maj", "A minor" → "A min". */
export function shortKey(key: string) {
  return key
    .replace(/\s*major$/i, " maj")
    .replace(/\s*minor$/i, " min")
    .replace(/\s*dorian$/i, " dor")
    .replace(/^([A-G])b/, "$1♭")
    .replace(/^([A-G])#/, "$1♯");
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "6 stems + Other" / "5 stems". */
export function stemSummary(stems: readonly string[]) {
  const named = stems.filter((k) => k !== "other").length;
  return `${plural(named, "stem")}${stems.includes("other") ? " + Other" : ""}`;
}

/** Short failure reason for the artist line ("timed out", "couldn't decode"). */
function failureReason(message: string | null | undefined) {
  if (!message) return "separation failed";
  const m = message.replace(/\.?\s*(Credits?|Usage) (have been |has been )?(refunded|returned)\.?/i, "");
  if (/time.?out|timed out/i.test(m)) return "timed out";
  if (/decod|unsupported|playable/i.test(m)) return "couldn’t read the audio";
  if (/start/i.test(m)) return "couldn’t start";
  return m.length > 32 ? "separation failed" : m.toLowerCase() || "failed";
}

function CardMenu({ song, onDelete }: { song: SongSummary; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="lib-card-menu" aria-label={`More for ${song.title}`}>
        <MoreHorizontal size={16} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="lib-menu">
        <DropdownMenuItem onClick={onDelete}>
          <Trash2 size={15} />
          Delete song
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 4 px stem strip: one segment per stem in mixer order; grey when none. */
export function StemStrip({ stems }: { stems: readonly string[] }) {
  const sorted = [...stems].sort(byMixerOrder);
  return (
    <div className="lib-strip" aria-hidden="true">
      {sorted.length ? (
        sorted.map((k) => <i key={k} style={{ background: stemColor(k) }} />)
      ) : (
        <i data-none />
      )}
    </div>
  );
}

export interface SongCardActions {
  onDelete: (song: SongSummary) => void;
  onChooseStems: (song: SongSummary) => void;
  onRetry: (song: SongSummary) => void;
  /** Absent when link import is switched off: failed imports offer Remove. */
  onRetryImport?: (song: SongSummary) => void;
  busy?: boolean;
}

export const SongCard = forwardRef<
  HTMLElement,
  {
    song: SongSummary;
    index: number;
    family?: CoverFamily;
    /** Stems just landed this session: colour the cover in once. */
    reveal?: boolean;
  } & SongCardActions
>(function SongCard(
  { song, index, family, reveal, onDelete, onChooseStems, onRetry, onRetryImport, busy },
  ref,
) {
  const vt = { viewTransitionName: coverTransitionName(song.id) };
  const menu = <CardMenu song={song} onDelete={() => onDelete(song)} />;
  const style = { "--i": index } as React.CSSProperties;

  if (song.status === "ready") {
    const meta = [
      song.bpm ? `${Math.round(song.bpm)} bpm` : null,
      formatTime(song.durationSec || 0),
    ].filter(Boolean);
    return (
      <article
        ref={ref}
        className="lib-card"
        data-kind="ready"
        data-song-id={song.id}
        data-reveal={reveal || undefined}
        style={style}
      >
        <div className="lib-cover">
          <Link
            to="/songs/$songId"
            params={{ songId: song.id }}
            className="lib-cover-link"
            tabIndex={-1}
            aria-hidden="true"
          >
            <SongCover song={song} family={family} className="lib-cover-art" style={vt} />
          </Link>
          <Link
            to="/songs/$songId"
            params={{ songId: song.id }}
            className="lib-open"
            aria-label={`Open ${song.title} in the mixer`}
          >
            Open mixer <ArrowRight size={12} strokeWidth={2.25} />
          </Link>
          {menu}
        </div>
        <StemStrip stems={song.stems} />
        <div className="lib-card-text">
          <h3 className="lib-card-title">
            <Link
              to="/songs/$songId"
              params={{ songId: song.id }}
              className="lib-card-link"
              tabIndex={-1}
            >
              {song.title}
            </Link>
          </h3>
          <p className="lib-card-sub">
            {song.artist ? `${song.artist} · ` : ""}
            {stemSummary(song.stems)}
          </p>
        </div>
        <div className="lib-card-foot">
          <span className="lib-meta">
            {song.key && <ChordName name={shortKey(song.key)} />}
            {meta.map((m, i) => (
              <span key={i}>
                {(song.key || i > 0) && <span className="lib-dot"> · </span>}
                {m}
              </span>
            ))}
          </span>
        </div>
      </article>
    );
  }

  const importFailed = song.status === "import_failed";
  const failed = song.status === "failed" || importFailed;
  const from = song.source?.provider === "spotify" ? "From Spotify" : null;
  const unfinished = song.status === "awaiting_upload";
  const action = importFailed ? (
    onRetryImport ? (
      <button
        type="button"
        className="lib-btn lib-btn-outline lib-btn-sm"
        disabled={busy}
        onClick={() => onRetryImport(song)}
        aria-label={`Retry importing ${song.title}`}
      >
        <RotateCw size={12} strokeWidth={2.25} />
        Retry
      </button>
    ) : (
      <button
        type="button"
        className="lib-btn lib-btn-outline lib-btn-sm"
        onClick={() => onDelete(song)}
      >
        Remove
      </button>
    )
  ) : failed ? (
    <button
      type="button"
      className="lib-btn lib-btn-outline lib-btn-sm"
      disabled={busy}
      onClick={() => onRetry(song)}
      aria-label={`Retry ${song.title}`}
    >
      <RotateCw size={12} strokeWidth={2.25} />
      Retry
    </button>
  ) : unfinished ? (
    <button
      type="button"
      className="lib-btn lib-btn-outline lib-btn-sm"
      onClick={() => onDelete(song)}
    >
      Remove
    </button>
  ) : (
    <button
      type="button"
      className="lib-btn lib-btn-outline lib-btn-sm"
      onClick={() => onChooseStems(song)}
    >
      Choose stems
    </button>
  );
  return (
    <article
      ref={ref}
      className="lib-card"
      data-kind={failed ? "failed" : "unseparated"}
      data-song-id={song.id}
      style={style}
    >
      <div className="lib-cover">
        <SongCover song={song} className="lib-cover-art" style={vt} />
        <span className="lib-badge lib-cover-badge">
          {failed ? (
            <AlertCircle size={12} strokeWidth={2} aria-hidden="true" />
          ) : (
            <CircleDashed size={12} strokeWidth={2} aria-hidden="true" />
          )}
          {failed ? "Failed" : "Not separated"}
        </span>
        {menu}
      </div>
      <StemStrip stems={[]} />
      <div className="lib-card-text">
        <h3 className="lib-card-title">{song.title}</h3>
        {importFailed ? (
          <p className="lib-card-sub lib-import-reason" title={song.importError || undefined}>
            {song.importError || "We couldn’t import this song."}
          </p>
        ) : (
          <p className="lib-card-sub">
            {failed
              ? `${song.artist ? `${song.artist} · ` : ""}${failureReason(song.job?.message)}`
              : unfinished
                ? "Upload didn’t finish"
                : song.artist || from || "Uploaded file"}
          </p>
        )}
      </div>
      <div className="lib-card-foot">
        {failed ? (
          <span className="lib-note">{importFailed ? from || "Link import" : "Not charged"}</span>
        ) : (
          <span className="lib-meta">{formatTime(song.durationSec || 0)}</span>
        )}
        {action}
      </div>
    </article>
  );
});
