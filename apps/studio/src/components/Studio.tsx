import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ChevronDown,
  Clapperboard,
  Download,
  Link2,
  Maximize2,
  Scan,
  TextQuote,
} from "lucide-react";
import { STEM_LABELS, type StemKind } from "@core/stems";
import { songQuery, songsQuery, meQuery, queryClient } from "../lib/queries";
import { allowanceError, api } from "../lib/api";
import type { SongDetail } from "../lib/api-types";
import { openPaywall } from "../lib/billing";
import { useLive } from "../lib/live";
import { jobView } from "./library/stages";
import { hue } from "./picker/hue";
import { SongCover } from "./covers/SongCover";
import { coverTransitionName } from "./library/JobCard";
import { useStudioStore } from "../store/studioStore";
import StemRow from "./StemRow";
import Waveform, { waveStyle } from "./Waveform";
import ExportPanel from "./ExportPanel";
import ShortPanel from "./ShortPanel";
import Lyrics from "./Lyrics";
import TransportDock from "./TransportDock";
import { Hint } from "./Hint";
import { ChordName } from "./brand/ChordName";
import { MixerSkeleton } from "./mixer/MixerSkeleton";
import { ChordsRow, Ruler, SectionsRow, TimelineOverlay } from "./mixer/Timeline";
import { useView, tOf, windowAround, type ZoomMode } from "./mixer/view";
import { isSmall, useMixerLayout, WINDOW_BARS, type MixerLayout } from "./mixer/layout";
import { MoreMenu } from "./mixer/MoreMenu";
import { LaneSheet } from "./mixer/LaneSheet";
import { useClock } from "../lib/animation";
import { useTransitionSettled } from "../lib/pageTransition";
import { ago, beatMap, laneRank, spellKey } from "./mixer/music";
import { setCountInBars, togglePlayback } from "./mixer/playback";
import "../assets/screens/mixer.css";
import { track } from "../lib/analytics";

/** Lanes visible before the stack scrolls. */
const MAX_VISIBLE_LANES = 7;

function Lane({
  kind,
  scale,
  layout,
  onOpen,
}: {
  kind: StemKind;
  scale: number;
  layout: MixerLayout;
  onOpen?: () => void;
}) {
  const peaks = useStudioStore((s) => s.peaks[kind]),
    muted = useStudioStore((s) => !!s.project.mixer[kind]?.muted),
    silencedBySolo = useStudioStore(
      (s) =>
        s.stemKinds.some((k) => s.project.mixer[k]?.soloed) &&
        !s.project.mixer[kind]?.soloed,
    ),
    loading = useStudioStore((s) => s.loading),
    // Still downloading: the wave is dim and fills as this stem arrives.
    loaded = useStudioStore((s) => (s.progress ? (s.progress.files[kind] ?? 0) : null));
  return (
    <div
      className="mx-lane"
      data-downloading={loaded !== null || undefined}
      style={{ "--hue": hue(kind), "--loaded": loaded ?? 1 } as React.CSSProperties}
    >
      <StemRow kind={kind} layout={layout} onOpen={onOpen} />
      <div className="mx-lane-wave" {...seekProps(`Seek in ${kind} waveform`)}>
        {peaks?.length ? (
          <Waveform
            peaks={peaks}
            color={hue(kind)}
            dimmed={muted || silencedBySolo}
            style={waveStyle(kind)}
            scale={scale}
          />
        ) : (
          <div className={loading ? "mx-breathe" : "mx-flat"} />
        )}
      </div>
    </div>
  );
}

/** Click/arrow-key seeking shared by every lane's waveform. */
function seekProps(label: string) {
  return {
    role: "slider",
    tabIndex: 0,
    "aria-label": label,
    "aria-valuemin": 0,
    "aria-valuemax": Math.round(useStudioStore.getState().duration),
    "aria-valuenow": 0,
    "data-wave-slider": true,
    onClick: (e: React.MouseEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      useStudioStore
        .getState()
        .seek(tOf(e.clientX - rect.left, { ...useView.getState(), width: rect.width }));
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        e.stopPropagation();
        const s = useStudioStore.getState();
        s.seek((s.engine?.currentTime || 0) + (e.key === "ArrowLeft" ? -5 : 5));
      }
    },
  } as const;
}

/** The uploaded mix, playing while its stems are being made. */
function OriginalLane() {
  const peaks = useStudioStore((s) => s.originalPeaks);
  const scale = useMemo(() => {
    let max = 0;
    for (const v of peaks) if (v > max) max = v;
    return max > 0 ? 0.95 / max : 1;
  }, [peaks]);
  return (
    <div
      className="mx-lane"
      data-original
      style={{ "--hue": "var(--tb-text-2)" } as React.CSSProperties}
    >
      <div className="mx-strip">
        <span className="mx-rail" aria-hidden="true" />
        <div className="mx-strip-main">
          <span className="mx-strip-head">
            <span className="mx-strip-name">Original</span>
          </span>
          <span className="mx-strip-status">Full mix</span>
        </div>
      </div>
      <div className="mx-lane-wave" {...seekProps("Seek in the original")}>
        {peaks.length ? (
          <Waveform peaks={peaks} color="var(--tb-text-2)" dimmed={false} scale={scale} />
        ) : (
          <div className="mx-breathe" />
        )}
      </div>
    </div>
  );
}

/** A stem that is still being separated: skeleton wave and live stage. */
function PendingLane({ kind, status }: { kind: StemKind; status: string }) {
  return (
    <div
      className="mx-lane"
      data-pending
      style={{ "--hue": hue(kind) } as React.CSSProperties}
    >
      <div className="mx-strip">
        <span className="mx-rail" aria-hidden="true" />
        <div className="mx-strip-main">
          <span className="mx-strip-head">
            <span className="mx-strip-name" title={STEM_LABELS[kind] || kind}>
              {STEM_LABELS[kind] || kind}
            </span>
          </span>
          <span className="mx-strip-status">{status}</span>
        </div>
      </div>
      <div className="mx-lane-wave" aria-hidden="true">
        <div className="mx-skel-wave" />
      </div>
    </div>
  );
}

/** What the pending lanes say: "Separating stems · 40%". */
function pendingStatus(detail: SongDetail, upgrading: boolean) {
  const job = detail.song.job;
  if (upgrading || detail.files || job?.status === "done") return "Loading stems…";
  if (!job || job.status === "queued" || job.stage === "queued")
    return "Waiting for a GPU";
  const view = jobView(detail.song);
  return `${view.headline} · ${Math.round((job.progress || 0) * 100)}%`;
}

function ZoomControl({
  mode,
  canLoop,
  onChange,
}: {
  mode: ZoomMode;
  canLoop: boolean;
  onChange: (m: ZoomMode) => void;
}) {
  const bar = useRef<HTMLDivElement>(null),
    pill = useRef<HTMLSpanElement>(null),
    first = useRef(true);
  useLayoutEffect(() => {
    const place = (animate: boolean) => {
      const active = bar.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
      const p = pill.current;
      if (!active || !p) return;
      if (!animate) p.style.transition = "none";
      p.style.transform = `translateX(${active.offsetLeft}px)`;
      p.style.width = `${active.offsetWidth}px`;
      if (!animate) {
        void p.offsetWidth;
        p.style.transition = "";
      }
    };
    place(!first.current);
    first.current = false;
    const ro = new ResizeObserver(() => place(false));
    if (bar.current) ro.observe(bar.current);
    return () => ro.disconnect();
  }, [mode]);
  return (
    <div className="mx-zoom" role="group" aria-label="Zoom" ref={bar}>
      <span className="mx-zoom-label">Zoom</span>
      <span className="mx-zoom-pill" ref={pill} aria-hidden="true" />
      <button aria-pressed={mode === "song"} onClick={() => onChange("song")}>
        <Maximize2 size={13} />
        Full song
      </button>
      <Hint label={canLoop ? "Zoom to the loop" : "Make a loop first (L or drag the ruler)"}>
        <button
          aria-pressed={mode === "loop"}
          aria-disabled={!canLoop}
          onClick={() => canLoop && onChange("loop")}
        >
          <Scan size={13} />
          Fit loop
        </button>
      </Hint>
    </div>
  );
}

export default function Studio({ songId }: { songId: string }) {
  // Live events (lib/live.ts) refresh this; polling only while they're down.
  const live = useLive((s) => s.connected);
  const { data, isPending, isFetching, error } = useQuery({
    ...songQuery(songId),
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: (q) =>
      live
        ? false
        : q.state.data?.song.status === "processing"
          ? 2000
          : q.state.data?.analysisPending
            ? 5000
            : false,
  });
  // The cover flies in from the library first; swapping screens or decoding
  // audio under it would cut the flight short.
  const settled = useTransitionSettled();
  const source = useStudioStore((s) => s.source),
    upgrading = useStudioStore((s) => s.upgrading);
  const [retrying, setRetrying] = useState(false),
    [retryError, setRetryError] = useState("");
  const load = useStudioStore((s) => s.load),
    loading = useStudioStore((s) => s.loading),
    loadError = useStudioStore((s) => s.error),
    saving = useStudioStore((s) => s.saving),
    saveError = useStudioStore((s) => s.saveError);
  const stemKinds = useStudioStore((s) => s.stemKinds),
    tempo = useStudioStore((s) => s.project.tempoKey),
    loop = useStudioStore((s) => s.project.loops[0]),
    storeDuration = useStudioStore((s) => s.duration),
    offset = useStudioStore((s) => s.project.beatGridOffsetSec),
    allPeaks = useStudioStore((s) => s.peaks);
  const mode = useView((v) => v.mode);
  const layout = useMixerLayout(),
    small = isSmall(layout);
  const [sheetKind, setSheetKind] = useState<StemKind | null>(null);
  const [lyricsOpen, setLyricsOpen] = useState(false),
    [copied, setCopied] = useState(false),
    [laneH, setLaneH] = useState(88),
    [more, setMore] = useState(0);
  const loaded = useRef<string | null>(null),
    lanesRef = useRef<HTMLDivElement>(null),
    defaulted = useRef<string | null>(null),
    pan = useRef<{ x: number; start: number; id: number; active: boolean } | null>(null),
    panned = useRef({ suppressClick: false, at: 0 }),
    following = useRef(0);
  const duration = storeDuration || data?.song.durationSec || 1;
  const analysis = data?.analysis ?? null;
  const map = useMemo(() => beatMap(analysis, offset), [analysis, offset]);
  const lanes = useMemo(
    () => [...stemKinds].sort((a, b) => laneRank(a) - laneRank(b)),
    [stemKinds],
  );
  // Stems on the way: the original plays in a lane of its own above them.
  const originalView =
    source === "original" || (!!data && !data.files && !!data.original && source !== "stems");
  const job = data?.song.job ?? null;
  const jobFailed = originalView && job?.status === "error";
  const pendingKinds = useMemo(() => {
    if (!originalView || !job || job.status === "error") return [];
    const kinds = job.stems.includes("other") ? job.stems : [...job.stems, "other" as StemKind];
    return [...kinds].sort((a, b) => laneRank(a) - laneRank(b));
  }, [originalView, job]);
  const laneCount = originalView ? 1 + pendingKinds.length : stemKinds.length;
  const scale = useMemo(() => {
    let max = 0;
    for (const p of Object.values(allPeaks))
      for (const v of p || []) if (v > max) max = v;
    return max > 0 ? 0.95 / max : 1;
  }, [allPeaks]);

  useEffect(() => {
    if (
      (data?.files || data?.original) &&
      settled &&
      !isFetching &&
      !error &&
      loaded.current !== songId
    ) {
      loaded.current = songId;
      track("mixer_opened", {
        song_id: songId,
        stem_count: Object.keys(data.files?.stems || {}).length,
        duration_sec: Math.round(data.song.durationSec || 0),
        original: !data.files,
      });
      setCountInBars(0);
      defaulted.current = null;
      useView.getState().set(0, data.song.durationSec || 1);
      useView.setState({ mode: "song" });
      void load(data);
    }
  }, [data, isFetching, error, load, songId, settled]);
  // Stems landed while the original plays: swap them in at the playhead
  // (or start over if the original hasn't finished loading yet).
  useEffect(() => {
    if (!data?.files || isFetching || loaded.current !== songId) return;
    const s = useStudioStore.getState();
    if (s.songId !== data.song.id || s.source === "stems") return;
    if (s.source === "original") void s.upgrade(data);
    else if (s.engine && s.loading && !s.detail?.files) void load(data);
  }, [data, isFetching, songId, load]);
  // Analysis arriving after the stems (chords, sections, beat grid).
  useEffect(() => {
    const s = useStudioStore.getState();
    if (data && s.songId === data.song.id) s.setAnalysis(data.analysis);
  }, [data?.analysis, data?.song.id]);
  useEffect(
    () => () => {
      loaded.current = null;
      useStudioStore.getState().dispose();
    },
    [songId],
  );
  useEffect(() => {
    document.documentElement.classList.add("mx-lock");
    return () => document.documentElement.classList.remove("mx-lock");
  }, []);

  // Zoom follows the loop while in "Fit loop"; "bars" (phones) keeps its
  // ~16-bar window; otherwise the view fits the song.
  const loopOn = !!loop?.enabled && loop.endSec - loop.startSec < duration - 0.5;
  const barsWindow = (t: number) => windowAround(t, map.bars, WINDOW_BARS, duration);
  useEffect(() => {
    const v = useView.getState();
    if (v.mode === "loop" && loopOn && loop) {
      const pad = (loop.endSec - loop.startSec) * 0.06;
      v.animateTo(loop.startSec - pad, loop.endSec + pad, "loop");
    } else if (small && (v.mode === "bars" || v.mode === "loop")) {
      if (v.mode === "loop" || v.end - v.start > duration)
        v.animateTo(...barsWindow(useStudioStore.getState().engine?.currentTime || 0), "bars");
    } else if (v.mode === "loop" || Math.abs(v.end - duration) > 0.01 || v.start !== 0)
      v.animateTo(0, duration, "song");
  }, [loopOn, loop?.startSec, loop?.endSec, duration]);
  // Phones open on "Fit loop" when a loop exists, else ~16 bars around the
  // playhead; wider layouts open on (and return to) "Full song".
  useEffect(() => {
    const live = useStudioStore.getState();
    if (loading || live.loading || !data?.files || live.songId !== data.song.id) return;
    const key = `${songId}:${small}`;
    if (defaulted.current === key) return;
    defaulted.current = key;
    const v = useView.getState();
    if (small) {
      if (v.mode !== "song") return;
      if (loopOn && loop) {
        const pad = (loop.endSec - loop.startSec) * 0.06;
        v.animateTo(loop.startSec - pad, loop.endSec + pad, "loop");
      } else
        v.animateTo(...barsWindow(useStudioStore.getState().engine?.currentTime || 0), "bars");
    } else if (v.mode === "bars") v.animateTo(0, duration, "song");
  }, [loading, small, songId, data?.files]);
  // The windowed view pages along with the playhead while playing (unless the
  // listener has just panned away to look around).
  useClock((t) => {
    const v = useView.getState();
    if (v.mode !== "bars" || !useStudioStore.getState().playing || pan.current?.active) return;
    const now = performance.now();
    if (now - panned.current.at < 4000 || now - following.current < 480) return;
    const span = v.end - v.start;
    if (span >= duration - 0.01) return;
    if (t > v.end - span * 0.04 || t < v.start) {
      following.current = now;
      v.animateTo(...barsWindow(t), "bars");
    }
  });
  const zoom = (m: ZoomMode) => {
    const v = useView.getState();
    if (m === "loop" && loop && loopOn) {
      const pad = (loop.endSec - loop.startSec) * 0.06;
      v.animateTo(loop.startSec - pad, loop.endSec + pad, "loop");
    } else if (m === "bars")
      v.animateTo(...barsWindow(useStudioStore.getState().engine?.currentTime || 0), "bars");
    else v.animateTo(0, duration, "song");
  };

  // Lane sizing: up to 7 lanes share the height; beyond that the stack
  // scrolls with a peeking lane, a bottom fade and a "more lanes" button.
  useLayoutEffect(() => {
    const el = lanesRef.current;
    if (!el) return;
    const measure = () => {
      const n = Math.max(1, laneCount);
      const h =
        n > MAX_VISIBLE_LANES
          ? el.clientHeight / (MAX_VISIBLE_LANES + 0.4)
          : el.clientHeight / n;
      setLaneH(Math.max(layout === "landscape" ? 50 : 56, Math.floor(h)));
      const hidden = Math.max(
        0,
        Math.ceil((el.scrollHeight - el.scrollTop - el.clientHeight - 2) / Math.max(1, h)),
      );
      setMore(hidden);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [laneCount, data?.files, layout]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        (e.target instanceof HTMLElement &&
          (["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(e.target.tagName) ||
            e.target.isContentEditable)) ||
        document.querySelector('[role="dialog"]')
      )
        return;
      const s = useStudioStore.getState();
      if (e.code === "Space") {
        e.preventDefault();
        void togglePlayback();
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        s.toggleLoop();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        s.toggleMetronome();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        s.seek((s.engine?.currentTime || 0) + (e.key === "ArrowLeft" ? -5 : 5));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (isPending || !settled) {
    const known = queryClient.getQueryData(songsQuery.queryKey)?.songs.find((s) => s.id === songId);
    return <MixerSkeleton song={known} layout={layout} />;
  }
  if (error)
    return (
      <div className="mx-root mx-state">
        <h1>We couldn’t load this song.</h1>
        <p role="alert">{error.message}</p>
        <div className="mx-state-actions">
          <button
            className="mx-btn is-primary"
            onClick={() => void queryClient.invalidateQueries({ queryKey: ["song", songId] })}
          >
            Try again
          </button>
          <Link to="/" className="mx-btn">
            Back to library
          </Link>
        </div>
      </div>
    );
  if (!data) return null;
  if (!data.files && !data.original)
    return (
      <div className="mx-root mx-state">
        <h1>
          {data.song.status === "processing"
            ? "Opening up your instruments…"
            : "This song isn’t ready to play."}
        </h1>
        <p>{data.song.job?.message || "Head to your library to follow its progress."}</p>
        <div className="mx-state-actions">
          <Link to="/" className="mx-btn">
            Back to library
          </Link>
        </div>
      </div>
    );

  const key = spellKey(analysis?.key || data.song.key, tempo.semitones);
  const origKey = tempo.semitones ? spellKey(analysis?.key || data.song.key, 0) : null;
  const bpm = analysis?.bpm || data.song.bpm;
  // "6 stems + Other": Other is the free remainder, counted apart (04).
  const hasOther = data.song.stems.includes("other");
  const stemCount = data.song.stems.length - (hasOther ? 1 : 0);
  const separatedAt = data.song.job?.createdAt || data.song.createdAt;
  // Still finding key/chords/sections: the stems (or original) play meanwhile.
  const analysisWaiting =
    !!data.analysisPending || (originalView && job?.status !== "error" && !!job);
  const retrySplit = async () => {
    const stems = job?.stems;
    if (!stems?.length) return;
    setRetrying(true);
    setRetryError("");
    try {
      const r = await api.separate(songId, stems);
      queryClient.setQueryData(meQuery.queryKey, (old) =>
        old ? { ...old, plan: r.plan } : old,
      );
      await queryClient.invalidateQueries({ queryKey: ["song", songId] });
      void queryClient.invalidateQueries({ queryKey: ["songs"] });
    } catch (e) {
      const reason = allowanceError(e);
      if (reason)
        openPaywall({
          origin: "separate",
          reason,
          pending: { songId, title: data.song.title, stems },
        });
      else setRetryError((e as Error).message);
    } finally {
      setRetrying(false);
    }
  };
  const back = (
    <Link to="/" className="mx-back" aria-label="Back to library">
      <ArrowLeft size={18} />
    </Link>
  );
  const exportStems = () => useStudioStore.getState().openExport();
  const toggleLyrics = () =>
    setLyricsOpen((o) => {
      track("lyrics_toggled", { on: !o, song_id: songId });
      return !o;
    });
  const lyricsButton = (
    <button
      className="mx-btn is-ghost"
      aria-pressed={lyricsOpen}
      aria-controls="lyrics-panel"
      onClick={toggleLyrics}
    >
      <TextQuote size={15} />
      Lyrics
    </button>
  );
  const stemsReady = source === "stems" && !loading;
  const exportButton = (
    <button
      className="mx-btn is-primary"
      disabled={!stemsReady}
      title={stemsReady ? undefined : "Export opens when the stems are ready"}
      onClick={exportStems}
    >
      <Download size={16} />
      Export stems
    </button>
  );
  const openShort = () => {
    track("short_dialog_opened", { song_id: songId, layout });
    useStudioStore.getState().openShort();
  };
  const shortButton = (
    <button
      className="mx-btn"
      disabled={!stemsReady}
      title={stemsReady ? undefined : "Opens when the stems are ready"}
      onClick={openShort}
    >
      <Clapperboard size={15} />
      Export as Short
    </button>
  );
  const menu = (
    <MoreMenu
      mode={mode}
      canLoop={loopOn}
      onZoom={zoom}
      windowLabel={small ? (map.bars.length > 1 ? `${WINDOW_BARS} bars` : "30 seconds") : undefined}
      lyrics={small ? { open: lyricsOpen, toggle: toggleLyrics } : undefined}
      onExport={small ? exportStems : undefined}
      onShort={layout === "desktop" ? undefined : openShort}
      exportDisabled={!stemsReady}
    />
  );
  const title = (
    <div className="mx-title">
      {/* The Library card's cover docks here (250 ms, shared element). */}
      <span
        className="mx-cover"
        style={{ viewTransitionName: coverTransitionName(songId) }}
        aria-hidden="true"
      >
        <SongCover song={data.song} priority />
      </span>
      <div className="mx-title-text">
      <h1>
        <span>{data.song.title}</span>
        <span className="mx-artist">{data.song.artist || "Your upload"}</span>
      </h1>
      <p className="mx-sub">
        {originalView ? (
          jobFailed ? (
            "Original · separation didn’t finish"
          ) : job ? (
            <>Original · {pendingStatus(data, upgrading)}</>
          ) : (
            "Original · not separated yet"
          )
        ) : (
          <>
            Separated {ago(separatedAt)} · {stemCount} {stemCount === 1 ? "stem" : "stems"}
            {hasOther ? " + Other" : ""}
          </>
        )}
        <span className="save-status" role="status" data-state={saveError ? "error" : saving ? "saving" : "saved"}>
          {saveError ? (
            <>
              {" · "}Changes not saved{" "}
              <button className="mx-link" onClick={() => useStudioStore.getState().persist()}>
                Retry
              </button>
            </>
          ) : saving ? (
            " · Saving…"
          ) : (
            <span className="sr-only">All changes saved</span>
          )}
        </span>
      </p>
      </div>
    </div>
  );
  const chips = (
    <div className="mx-chips">
      <div className="mx-chip">
        <span className="mx-chip-label">
          <span className="mx-chip-name">Key</span>
          {origKey && (
            <span className="mx-chip-orig">
              <span className="mx-chip-sep">{" · "}</span>
              {"orig "}
              <ChordName name={origKey.root} mono={false} />
            </span>
          )}
        </span>
        <span className="mx-chip-value" data-testid="key">
          {key ? (
            <ChordName name={key.name} />
          ) : analysisWaiting ? (
            "Detecting…"
          ) : (
            "Not detected"
          )}
        </span>
      </div>
      <div className="mx-chip">
        <span className="mx-chip-label">
          <span className="mx-chip-name">Tempo</span>
          {bpm && tempo.tempoRatio !== 1 ? (
            <span className="mx-chip-orig">
              <span className="mx-chip-sep">{" · "}</span>
              {`orig ${Math.round(bpm)}`}
            </span>
          ) : null}
        </span>
        <span className="mx-chip-value" data-testid="tempo">
          {bpm
            ? `${Math.round(bpm * tempo.tempoRatio)} bpm`
            : analysisWaiting
              ? "Detecting…"
              : "Not detected"}
        </span>
      </div>
      {map.bars.length > 1 && (
        <div className="mx-chip">
          <span className="mx-chip-label">
            <span className="mx-chip-name">Meter</span>
          </span>
          <span className="mx-chip-value">{map.beatsPerBar}/4</span>
        </div>
      )}
    </div>
  );
  return (
    <div className="mx-root" data-loading={loading} data-layout={layout}>
      {layout === "desktop" ? (
        <header className="mx-top">
          {back}
          {title}
          {chips}
          <div className="mx-actions">
            <ZoomControl mode={mode} canLoop={loopOn} onChange={zoom} />
            {lyricsButton}
            <Hint label="Copy a link to this mix. Only you can open it.">
              <button
                className="mx-btn"
                onClick={() => {
                  track("share_link_copied", { song_id: songId, from: "top_bar" });
                  void navigator.clipboard?.writeText(window.location.href).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  });
                }}
              >
                <Link2 size={15} />
                <span className="t-text-swap">{copied ? "Link copied" : "Share"}</span>
              </button>
            </Hint>
            {shortButton}
            {exportButton}
          </div>
        </header>
      ) : layout === "compact" ? (
        <header className="mx-top">
          {back}
          {title}
          {chips}
          <div className="mx-actions">
            {lyricsButton}
            {exportButton}
            {menu}
          </div>
        </header>
      ) : layout === "phone" ? (
        <header className="mx-top">
          {back}
          {title}
          {menu}
          {chips}
        </header>
      ) : null}
      <section className="mx-panel" aria-label="Mixer">
        {loadError && (
          <div className="mx-alert" role="alert">
            {loadError}
          </div>
        )}
        <div className="mx-timeline">
          <Ruler map={map} duration={duration} />
          <SectionsRow
            analysis={analysis}
            map={map}
            duration={duration}
            pending={analysisWaiting}
          />
          <ChordsRow
            analysis={analysis}
            pending={analysisWaiting}
            semitones={tempo.semitones}
            preferFlats={key?.preferFlats ?? true}
            duration={duration}
          />
          <div className="mx-lanes-wrap">
            <div
              className="mx-lanes"
              ref={lanesRef}
              style={{ "--lane-h": `${laneH}px` } as React.CSSProperties}
              data-pannable={mode !== "song"}
              onPointerDown={(e) => {
                panned.current.suppressClick = false;
                const v = useView.getState();
                if (
                  e.button !== 0 ||
                  v.end - v.start >= duration - 0.01 ||
                  !(e.target as Element).closest(".mx-lane-wave")
                )
                  return;
                pan.current = { x: e.clientX, start: v.start, id: e.pointerId, active: false };
              }}
              onPointerMove={(e) => {
                const p = pan.current;
                if (!p || p.id !== e.pointerId) return;
                const dx = e.clientX - p.x;
                if (!p.active) {
                  if (Math.abs(dx) < 8) return;
                  p.active = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                }
                const v = useView.getState();
                v.panTo(p.start - (dx / Math.max(1, v.width)) * (v.end - v.start), duration);
              }}
              onPointerUp={() => {
                if (pan.current?.active)
                  panned.current = { suppressClick: true, at: performance.now() };
                pan.current = null;
              }}
              onPointerCancel={() => (pan.current = null)}
              onClickCapture={(e) => {
                if (!panned.current.suppressClick) return;
                panned.current.suppressClick = false;
                e.stopPropagation();
              }}
            >
              {originalView ? (
                <>
                  <OriginalLane />
                  {pendingKinds.map((k) => (
                    <PendingLane key={k} kind={k} status={pendingStatus(data, upgrading)} />
                  ))}
                  {jobFailed ? (
                    <div className="mx-lane-note" role="alert">
                      <p>
                        {job?.errorCode === "canceled"
                          ? "This separation was canceled. It didn’t count toward your plan."
                          : job?.message ||
                            "We couldn’t separate this song. It didn’t count toward your plan."}
                        {retryError && <span className="mx-lane-note-error"> {retryError}</span>}
                      </p>
                      <button
                        className="mx-btn is-primary"
                        disabled={retrying}
                        onClick={() => void retrySplit()}
                      >
                        {retrying ? "Starting…" : "Try again"}
                      </button>
                    </div>
                  ) : (
                    !job && (
                      <div className="mx-lane-note">
                        <p>Choose stems from your library to separate this song.</p>
                        <Link to="/" className="mx-btn">
                          Back to library
                        </Link>
                      </div>
                    )
                  )}
                </>
              ) : (
                lanes.map((k) => (
                  <Lane
                    key={k}
                    kind={k}
                    scale={scale}
                    layout={layout}
                    onOpen={layout === "desktop" ? undefined : () => setSheetKind(k)}
                  />
                ))
              )}
            </div>
            {more > 0 && (
              <button
                className="mx-more"
                onClick={() =>
                  lanesRef.current?.scrollBy({ top: laneH * 2, behavior: "smooth" })
                }
              >
                <ChevronDown size={14} />
                {more} more {more === 1 ? "lane" : "lanes"}
              </button>
            )}
          </div>
          <TimelineOverlay analysis={analysis} duration={duration} />
          <aside
            className="mx-lyrics-drawer"
            data-open={lyricsOpen}
            aria-label="Lyrics"
            aria-hidden={!lyricsOpen}
            inert={!lyricsOpen}
          >
            <Lyrics />
          </aside>
        </div>
        <TransportDock
          embedded
          layout={layout}
          lead={layout === "landscape" ? back : undefined}
          trail={layout === "landscape" ? menu : undefined}
          analysisWaiting={analysisWaiting}
        />
      </section>
      <ExportPanel />
      <ShortPanel />
      {layout !== "desktop" && (
        <LaneSheet kind={sheetKind} onClose={() => setSheetKind(null)} />
      )}
    </div>
  );
}
