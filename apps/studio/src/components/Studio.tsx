import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ChevronDown,
  Download,
  Link2,
  Maximize2,
  Scan,
  TextQuote,
} from "lucide-react";
import type { StemKind } from "@core/stems";
import { songQuery, queryClient } from "../lib/queries";
import { hue } from "./picker/hue";
import { SongCover } from "./covers/SongCover";
import { coverTransitionName } from "./library/JobCard";
import { useStudioStore } from "../store/studioStore";
import StemRow from "./StemRow";
import Waveform, { waveStyle } from "./Waveform";
import ExportPanel from "./ExportPanel";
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
    loading = useStudioStore((s) => s.loading);
  return (
    <div
      className="mx-lane"
      style={{ "--hue": hue(kind) } as React.CSSProperties}
    >
      <StemRow kind={kind} layout={layout} onOpen={onOpen} />
      <div
        className="mx-lane-wave"
        role="slider"
        tabIndex={0}
        aria-label={`Seek in ${kind} waveform`}
        aria-valuemin={0}
        aria-valuemax={Math.round(useStudioStore.getState().duration)}
        aria-valuenow={0}
        data-wave-slider
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          useStudioStore
            .getState()
            .seek(tOf(e.clientX - rect.left, { ...useView.getState(), width: rect.width }));
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            e.stopPropagation();
            const s = useStudioStore.getState();
            s.seek((s.engine?.currentTime || 0) + (e.key === "ArrowLeft" ? -5 : 5));
          }
        }}
      >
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
  const { data, isPending, isFetching, error } = useQuery({
    ...songQuery(songId),
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: (q) =>
      q.state.data?.song.status === "processing" ? 2000 : false,
  });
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
  const scale = useMemo(() => {
    let max = 0;
    for (const p of Object.values(allPeaks))
      for (const v of p || []) if (v > max) max = v;
    return max > 0 ? 0.95 / max : 1;
  }, [allPeaks]);

  useEffect(() => {
    if (data?.files && !isFetching && !error && loaded.current !== songId) {
      loaded.current = songId;
      track("mixer_opened", {
        song_id: songId,
        stem_count: Object.keys(data.files.stems).length,
        duration_sec: Math.round(data.song.durationSec || 0),
      });
      setCountInBars(0);
      defaulted.current = null;
      useView.getState().set(0, data.song.durationSec || 1);
      useView.setState({ mode: "song" });
      void load(data);
    }
  }, [data, isFetching, error, load, songId]);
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
      const n = Math.max(1, stemKinds.length);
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
  }, [stemKinds.length, data?.files, layout]);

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

  if (isPending) return <MixerSkeleton />;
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
  if (!data.files)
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
  const exportButton = (
    <button className="mx-btn is-primary" disabled={loading} onClick={exportStems}>
      <Download size={16} />
      Export stems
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
      exportDisabled={loading}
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
        <SongCover song={data.song} />
      </span>
      <div className="mx-title-text">
      <h1>
        <span>{data.song.title}</span>
        <span className="mx-artist">{data.song.artist || "Your upload"}</span>
      </h1>
      <p className="mx-sub">
        Separated {ago(separatedAt)} · {stemCount} {stemCount === 1 ? "stem" : "stems"}
        {hasOther ? " + Other" : ""}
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
          {key ? <ChordName name={key.name} /> : "Not detected"}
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
          {bpm ? `${Math.round(bpm * tempo.tempoRatio)} bpm` : "Not detected"}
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
          <SectionsRow analysis={analysis} map={map} duration={duration} />
          <ChordsRow
            analysis={analysis}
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
              {lanes.map((k) => (
                <Lane
                  key={k}
                  kind={k}
                  scale={scale}
                  layout={layout}
                  onOpen={layout === "desktop" ? undefined : () => setSheetKind(k)}
                />
              ))}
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
        />
      </section>
      <ExportPanel />
      {layout !== "desktop" && (
        <LaneSheet kind={sheetKind} onClose={() => setSheetKind(null)} />
      )}
    </div>
  );
}
