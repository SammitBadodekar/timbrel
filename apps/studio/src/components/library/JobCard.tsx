import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Hourglass, LoaderCircle } from "lucide-react";
import { STEM_LABELS, type StemKind } from "@core/stems";
import type { SongSummary } from "../../lib/api-types";
import { songQuery } from "../../lib/queries";
import { useLive } from "../../lib/live";
import { stemColor } from "../../lib/stemColors";
import { SongCover } from "../covers/SongCover";
import { byMixerOrder, mixerRank } from "../covers/generate";
import { jobView, overallProgress, RAIL } from "./stages";

export const coverTransitionName = (id: string) =>
  `track-${id.replace(/[^a-zA-Z0-9-]/g, "")}`;

const SETTLED = {
  processing: new Set(["ready", "failed", "uploaded"]),
  importing: new Set(["uploaded", "import_failed", "failed", "ready"]),
};

/**
 * Follows one in-flight song (separating, or importing from a link) and reports
 * when it settles: ready / failed, or uploaded / import_failed for imports.
 */
function useLiveSong(
  base: SongSummary,
  onSettled: (song: SongSummary) => void,
): SongSummary {
  const polling = base.status === "processing" || base.status === "importing";
  const done =
    base.status === "importing" ? SETTLED.importing : SETTLED.processing;
  // Live events update this query; polling only while the stream is down.
  const live = useLive((s) => s.connected);
  const { data } = useQuery({
    ...songQuery(base.id),
    enabled: polling,
    refetchInterval: (q) =>
      live || done.has(q.state.data?.song.status ?? "") ? false : 2000,
  });
  const song = data?.song || base;
  const settled = useRef(false),
    callback = useRef(onSettled);
  callback.current = onSettled;
  useEffect(() => {
    if (polling && !settled.current && done.has(song.status)) {
      settled.current = true;
      callback.current(song);
    }
  }, [song, polling, done]);
  return song;
}

/**
 * "~40 s left" from the observed progress rate. The API sends no ETA, so this
 * only appears once a few seconds of real progress make the guess honest.
 */
function useEta(progress: number) {
  const first = useRef<{ t: number; p: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  if (!first.current && progress > 0.05) first.current = { t: now, p: progress };
  const f = first.current;
  if (!f || progress < 0.15 || progress >= 0.99) return null;
  const dt = (now - f.t) / 1000,
    dp = progress - f.p;
  if (dt < 2.5 || dp <= 0.02) return null;
  const left = ((1 - progress) * dt) / dp;
  if (left < 5) return "a few seconds left";
  if (left < 60) return `~${Math.max(5, Math.round(left / 5) * 5)} s left`;
  return `~${Math.round(left / 60)} min left`;
}

function StemChip({ kind, active }: { kind: StemKind; active: boolean }) {
  return (
    <li className="lib-chip" data-active={active || undefined}>
      <i style={{ background: stemColor(kind) }} />
      <span>{STEM_LABELS[kind] || kind}</span>
    </li>
  );
}

function Thumb({ song, queued }: { song: SongSummary; queued?: boolean }) {
  return (
    <span className="lib-job-thumb song-art" data-queued={queued || undefined}>
      <SongCover
        song={song}
        className="lib-job-cover"
        style={{ viewTransitionName: coverTransitionName(song.id) }}
      />
      {queued && <Hourglass size={13} strokeWidth={1.75} aria-hidden="true" />}
    </span>
  );
}

function Title({ song, fallback }: { song: SongSummary; fallback?: string }) {
  return (
    <p className="lib-job-title">
      <strong>{fallback ?? song.title}</strong>
      {song.artist && <span>{song.artist}</span>}
    </p>
  );
}

function CancelButton({
  song,
  onCancel,
  busy,
}: {
  song: SongSummary;
  onCancel: (song: SongSummary) => void;
  busy: boolean;
}) {
  return (
    <button
      type="button"
      className="lib-job-cancel"
      onClick={() => onCancel(song)}
      disabled={busy}
      aria-label={`Cancel ${song.title}`}
    >
      {busy ? <LoaderCircle size={14} className="lib-spin" aria-hidden="true" /> : "Cancel"}
    </button>
  );
}

interface RowProps {
  song: SongSummary;
  upload?: number;
  onCancel: (song: SongSummary) => void;
  cancelling: boolean;
}

function ActiveJob({ song, upload, onCancel, cancelling }: RowProps) {
  const view = jobView(song, upload);
  const max = useRef(0);
  const overall = overallProgress(song, upload);
  max.current = Math.max(max.current, overall);
  const value = Math.round(max.current * 100);
  const eta = useEta(upload === undefined ? song.job?.progress || 0 : 0);
  const stems = [...(song.job?.stems || [])].sort(byMixerOrder);
  const shown = stems.slice(0, 4),
    extra = stems.length - shown.length;
  const active = (kind: string) =>
    view.index === 2 &&
    view.refining.some((f) => mixerRank(f) === mixerRank(kind));
  const line = [`${view.index + 1} of ${RAIL.length}`, view.headline, eta]
    .filter(Boolean)
    .join(" · ");
  return (
    <div
      className="lib-jobrow job-progress"
      data-song-id={song.id}
      data-kind="active"
      tabIndex={-1}
    >
      <Thumb song={song} />
      <Title song={song} />
      <div className="lib-job-progress">
        <p className="lib-job-now" aria-live="polite">
          <span key={view.headline} className="lib-swap">
            {line}
          </span>
        </p>
        <div
          className="lib-stages"
          role="progressbar"
          aria-label={`${song.title} separation progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={value}
          aria-valuetext={`${view.headline}, ${value}%`}
        >
          {RAIL.map((label, i) => (
            <div
              key={label}
              className="lib-stage"
              data-state={i < view.index ? "done" : i === view.index ? "active" : "pending"}
            >
              <span className="lib-stage-track">
                <span
                  className="lib-stage-fill"
                  style={{
                    transform: `scaleX(${i < view.index ? 1 : i === view.index ? view.fill : 0})`,
                  }}
                />
              </span>
              <span className="lib-stage-label">{label}</span>
            </div>
          ))}
        </div>
      </div>
      {shown.length > 0 ? (
        <ul className="lib-chips" aria-label="Stems">
          {shown.map((kind) => (
            <StemChip key={kind} kind={kind} active={active(kind)} />
          ))}
          {extra > 0 && <li className="lib-chip lib-chip-more">+{extra}</li>}
        </ul>
      ) : (
        <span />
      )}
      <CancelButton song={song} onCancel={onCancel} busy={cancelling} />
    </div>
  );
}

function QueuedJob({ song, onCancel, cancelling }: RowProps) {
  return (
    <div
      className="lib-jobrow lib-jobrow-queued job-progress"
      data-song-id={song.id}
      data-kind="queued"
      tabIndex={-1}
    >
      <Thumb song={song} queued />
      <div className="lib-queued-text">
        <Title song={song} />
        <span className="lib-queued-note">Waiting for a GPU · starts automatically</span>
      </div>
      <CancelButton song={song} onCancel={onCancel} busy={cancelling} />
    </div>
  );
}

export const providerName = (song: SongSummary) =>
  song.source?.provider === "spotify" ? "Spotify" : "a link";

/** A link import in flight: indeterminate rail, provider named in text. */
function ImportJob({ song, onCancel, cancelling }: RowProps) {
  const resolved = song.title !== "Spotify song" || !!song.artist;
  return (
    <div
      className="lib-jobrow lib-import-job"
      data-song-id={song.id}
      data-kind="import"
      tabIndex={-1}
    >
      <Thumb song={song} />
      <Title song={song} fallback={resolved ? song.title : "Finding your song…"} />
      <div className="lib-job-progress">
        <p className="lib-job-now" aria-live="polite">
          Importing from {providerName(song)}…
        </p>
        <div
          className="lib-import-rail"
          role="progressbar"
          aria-label={`Importing ${resolved ? song.title : "song"} from ${providerName(song)}`}
          aria-valuetext="Importing"
        />
      </div>
      <span />
      <CancelButton song={song} onCancel={onCancel} busy={cancelling} />
    </div>
  );
}

function JobRow({
  base,
  upload,
  first,
  onSettled,
  onCancel,
  cancelling,
}: {
  base: SongSummary;
  upload?: number;
  first: boolean;
  onSettled: (song: SongSummary) => void;
  onCancel: (song: SongSummary) => void;
  cancelling: boolean;
}) {
  const song = useLiveSong(base, onSettled);
  const props = { song, upload, onCancel, cancelling };
  if (base.status === "importing") return <ImportJob {...props} />;
  // A queued job is a 48 px sub-row unless it is the only thing in flight.
  return !first && upload === undefined && jobView(song).queued ? (
    <QueuedJob {...props} />
  ) : (
    <ActiveJob {...props} />
  );
}

/** One strip for everything in flight: running jobs first, then queued rows. */
export function JobCard({
  songs,
  uploads,
  cancelling,
  onSettled,
  onCancel,
}: {
  songs: SongSummary[];
  uploads: Record<string, number>;
  cancelling: string | null;
  onSettled: (song: SongSummary) => void;
  onCancel: (song: SongSummary) => void;
}) {
  if (!songs.length) return null;
  const queued = (s: SongSummary) =>
    s.status !== "importing" && uploads[s.id] === undefined && jobView(s).queued;
  const ordered = [...songs.filter((s) => !queued(s)), ...songs.filter(queued)];
  return (
    <section className="lib-jobcard" aria-label="In progress">
      {ordered.map((s, i) => (
        <JobRow
          key={s.id}
          base={s}
          upload={uploads[s.id]}
          first={i === 0}
          onSettled={onSettled}
          onCancel={onCancel}
          cancelling={cancelling === s.id}
        />
      ))}
    </section>
  );
}
