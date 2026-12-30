import { useMemo, useRef, useState, type ReactNode } from "react";
import { Minus, Plus, Repeat, SkipBack, SlidersHorizontal } from "lucide-react";
import { useStudioStore } from "../store/studioStore";
import { useClock } from "../lib/animation";
import { formatTime } from "../lib/format";
import { MorphIcon } from "./MorphIcon";
import { Hint } from "./Hint";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import { ChordName } from "./brand/ChordName";
import { Meter } from "./mixer/Meter";
import {
  barBeatAt,
  beatMap,
  countAtOrBefore,
  formatClock,
  indexAt,
  loopBars,
  sectionNames,
  signed,
  soundingChord,
  spellKey,
} from "./mixer/music";
import { backToStart, setCountInBars, togglePlayback } from "./mixer/playback";
import { usePractice } from "./mixer/view";
import { isSmall, type MixerLayout } from "./mixer/layout";
import { Sheet } from "./mixer/Sheet";

function MetronomeGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M5.6 2.5h4.8L13 14H3L5.6 2.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M8 11 11.6 4.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function Stepper({
  label,
  value,
  down,
  up,
  onDown,
  onUp,
  canDown,
  canUp,
  testId,
  onReset,
  resetLabel,
}: {
  label: string;
  value: string;
  down: string;
  up: string;
  onDown: () => void;
  onUp: () => void;
  canDown: boolean;
  canUp: boolean;
  testId?: string;
  onReset?: () => void;
  resetLabel?: string;
}) {
  return (
    <div className="mx-stepper" role="group" aria-label={label}>
      <span className="mx-stepper-label">{label}</span>
      <button className="mx-step" aria-label={down} disabled={!canDown} onClick={onDown}>
        <Minus size={13} />
      </button>
      {onReset ? (
        <button
          className="mx-step-value"
          data-testid={testId}
          aria-label={resetLabel}
          onClick={onReset}
        >
          {value}
        </button>
      ) : (
        <span className="mx-step-value" data-testid={testId}>
          {value}
        </span>
      )}
      <button className="mx-step" aria-label={up} disabled={!canUp} onClick={onUp}>
        <Plus size={13} />
      </button>
    </div>
  );
}

/**
 * The mixer transport. Studio renders it inside the mixer panel
 * (`<TransportDock embedded />`); the AppShell's legacy `<TransportDock />`
 * mount renders nothing, so the shell can keep or drop it freely.
 *
 * Desktop: one row (the groups below use `display: contents`). Tablet and
 * small laptop: two rows, play/time/loop/chord over the practice steppers.
 * Phone: row 1 is play, time and the chord; row 2 is back-to-start, Loop and
 * a Practice button that opens Speed, Pitch, Count-in and the metronome in
 * a sheet. Landscape phone: one row, with the collapsed top bar's back and
 * ⋯ passed in as `lead` / `trail`.
 */
export default function TransportDock({
  embedded = false,
  layout = "desktop",
  lead,
  trail,
  analysisWaiting = false,
}: {
  embedded?: boolean;
  layout?: MixerLayout;
  lead?: ReactNode;
  trail?: ReactNode;
  /** Chords are still being worked out (shown instead of "No chords detected"). */
  analysisWaiting?: boolean;
}) {
  if (!embedded) return null;
  return (
    <Transport
      layout={layout}
      lead={lead}
      trail={trail}
      analysisWaiting={analysisWaiting}
    />
  );
}

function Transport({
  layout,
  lead,
  trail,
  analysisWaiting,
}: {
  layout: MixerLayout;
  lead?: ReactNode;
  trail?: ReactNode;
  analysisWaiting: boolean;
}) {
  const small = isSmall(layout);
  const [practiceOpen, setPracticeOpen] = useState(false);
  const playing = useStudioStore((s) => s.playing),
    counting = useStudioStore((s) => s.countingIn),
    loading = useStudioStore((s) => s.loading),
    progress = useStudioStore((s) => s.progress);
  const percent = Math.floor((progress?.total ?? 0) * 100),
    loadingWhat = progress && "original" in progress.files ? "song" : "stems";
  const duration = useStudioStore((s) => s.duration),
    tempo = useStudioStore((s) => s.project.tempoKey),
    offset = useStudioStore((s) => s.project.beatGridOffsetSec);
  const analysis = useStudioStore((s) => s.detail?.analysis ?? null),
    songKey = useStudioStore((s) => s.detail?.song.key ?? null),
    metronome = useStudioStore((s) => s.metronome),
    loop = useStudioStore((s) => s.project.loops[0]);
  const countInBars = usePractice((s) => s.countInBars);
  const map = useMemo(() => beatMap(analysis, offset), [analysis, offset]);
  const key = spellKey(analysis?.key || songKey, tempo.semitones);
  const chords = analysis?.chords || [];
  const sections = analysis?.sections || [];
  const names = useMemo(() => sectionNames(sections), [sections]);
  const time = useRef<HTMLSpanElement>(null),
    where = useRef<HTMLSpanElement>(null),
    shown = useRef({ time: "", where: "" });
  const [chord, setChord] = useState({ i: -1, beats: 0 });
  // Where back/restart goes right now (C5): the loop start inside a loop, else bar 1.
  const [inLoop, setInLoop] = useState(false);
  useClock((t) => {
    const display = formatClock(t);
    if (time.current && shown.current.time !== display) {
      time.current.textContent = display;
      shown.current.time = display;
    }
    const { bar, beat } = barBeatAt(map, t);
    const label = map.bars.length
      ? small
        ? `Bar ${bar} · beat ${beat}`
        : `Song time · bar ${bar} · beat ${beat}`
      : "Song time";
    if (where.current && shown.current.where !== label) {
      where.current.textContent = label;
      shown.current.where = label;
    }
    const i = indexAt(chords, t);
    let next = i + 1;
    while (next < chords.length && chords[next]!.label === "N") next++;
    const beats =
      next < chords.length
        ? countAtOrBefore(map.beats, chords[next]!.startSec + 0.02) -
          countAtOrBefore(map.beats, t)
        : 0;
    if (i !== chord.i || beats !== chord.beats) setChord({ i, beats });
    const l = useStudioStore.getState().project.loops[0];
    const inside = !!l?.enabled && t > l.startSec + 0.25;
    if (inside !== inLoop) setInLoop(inside);
  });
  const state = () => useStudioStore.getState();
  const current = chords[chord.i];
  let nextIdx = chord.i + 1;
  while (nextIdx < chords.length && chords[nextIdx]!.label === "N") nextIdx++;
  const upcoming = chords[nextIdx];
  const sound = (label?: string) =>
    label ? soundingChord(label, tempo.semitones, key?.preferFlats ?? true) : "";
  const span = loop ? loopBars(map, loop.startSec, loop.endSec) : null;
  const loopSection = loop
    ? sections.findIndex(
        (s) => Math.abs(s.startSec - loop.startSec) < 1.5 && Math.abs(s.endSec - loop.endSec) < 1.5,
      )
    : -1;
  const speed = Math.round(tempo.tempoRatio * 100);
  const back =
    inLoop && loop?.enabled
      ? { lead: "Back to loop start", detail: span ? `bar ${span.from}` : formatTime(loop.startSec) }
      : { lead: "Back to start", detail: map.bars.length ? "bar 1" : "0:00" };
  const prev = (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          className="mx-prev"
          aria-label={`${back.lead} · ${back.detail}`}
          onClick={backToStart}
        >
          <SkipBack size={16} />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" align="start" className="mx-tip">
        <b>{back.lead}</b> · {back.detail}
      </TooltipContent>
    </Tooltip>
  );
  const loopToggle = (
    <Hint label={loop?.enabled ? "Stop looping" : "Loop"} shortcut="L">
      <button
        className="mx-loop-toggle"
        aria-label="Loop"
        aria-pressed={!!loop?.enabled}
        onClick={() => state().toggleLoop()}
      >
        <Repeat size={15} />
        <span className="mx-loop-text">
          {loop?.enabled
            ? `Loop on · ${
                loopSection >= 0
                  ? names[loopSection]
                  : span && loop.endSec - loop.startSec < duration - 0.5
                    ? `bars ${span.from}–${span.to}`
                    : "whole song"
              }`
            : "Loop off"}
        </span>
      </button>
    </Hint>
  );
  const practice = (
    <>
      <Stepper
        label="Speed"
        value={`${speed}%`}
        down="Slower"
        up="Faster"
        canDown={tempo.tempoRatio > 0.5 + 1e-6}
        canUp={tempo.tempoRatio < 1.5 - 1e-6}
        onDown={() => state().setTempo(Math.round((tempo.tempoRatio - 0.05) * 100) / 100)}
        onUp={() => state().setTempo(Math.round((tempo.tempoRatio + 0.05) * 100) / 100)}
        onReset={speed !== 100 ? () => state().setTempo(1) : undefined}
        resetLabel="Reset speed to 100%"
        testId="speed"
      />
      <Stepper
        label="Pitch"
        value={`${signed(tempo.semitones)} st`}
        down="Down a semitone"
        up="Up a semitone"
        canDown={tempo.semitones > -12}
        canUp={tempo.semitones < 12}
        onDown={() => state().setSemitones(tempo.semitones - 1)}
        onUp={() => state().setSemitones(tempo.semitones + 1)}
        onReset={tempo.semitones ? () => state().setSemitones(0) : undefined}
        resetLabel="Reset pitch"
        testId="pitch"
      />
      <Stepper
        label="Count-in"
        value={countInBars ? `${countInBars} bar${countInBars > 1 ? "s" : ""}` : "Off"}
        down="Fewer count-in bars"
        up="More count-in bars"
        canDown={countInBars > 0}
        canUp={countInBars < 2}
        onDown={() => setCountInBars(countInBars - 1)}
        onUp={() => setCountInBars(countInBars + 1)}
      />
    </>
  );
  const click = (withText: boolean) => (
    <Hint label="Metronome" shortcut="M">
      <button
        className={withText ? "mx-click has-text" : "mx-click"}
        aria-label="Metronome"
        aria-pressed={metronome}
        onClick={() => state().toggleMetronome()}
      >
        <MetronomeGlyph />
        {withText && <span>Metronome {metronome ? "on" : "off"}</span>}
      </button>
    </Hint>
  );
  const changed = [
    speed !== 100 && `${speed}%`,
    tempo.semitones !== 0 && `${signed(tempo.semitones)} st`,
    countInBars > 0 && `${countInBars}-bar count-in`,
    metronome && "click",
  ].filter(Boolean);
  return (
    <div className="mx-transport" aria-label="Transport" role="toolbar">
      {lead}
      <div className="mx-t-main">
        {!small && prev}
        <Hint label={playing ? "Pause" : counting ? "Cancel count-in" : "Play"} shortcut="Space">
          <button
            className="mx-play"
            aria-label={playing ? "Pause" : counting ? "Cancel count-in" : "Play"}
            disabled={loading}
            data-loading={!!progress || undefined}
            onClick={() => void togglePlayback()}
          >
            {progress && (
              <svg className="mx-play-ring" viewBox="0 0 60 60" aria-hidden="true">
                <circle cx="30" cy="30" r="28.5" />
                <circle
                  cx="30"
                  cy="30"
                  r="28.5"
                  pathLength={1}
                  strokeDasharray="1 1"
                  strokeDashoffset={1 - progress.total}
                />
              </svg>
            )}
            <MorphIcon shape={playing || counting ? "pause" : "play"} />
          </button>
        </Hint>
        <div className="mx-time">
          <span className="mx-time-main">
            <span ref={time} data-testid="transport-time">
              0:00.0
            </span>
            <span className="mx-time-total"> / {formatTime(duration)}</span>
          </span>
          {progress && (
            <span
              className="mx-time-sub is-loading"
              role="progressbar"
              aria-label={`Loading ${loadingWhat}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              {percent < 100 ? `Loading ${loadingWhat} · ${percent}%` : `Preparing ${loadingWhat}…`}
            </span>
          )}
          <span ref={where} className="mx-time-sub" hidden={!!progress}>
            Song time
          </span>
        </div>
        {!small && loopToggle}
        <div className="mx-now" aria-live="off">
          <span className="mx-now-chord" data-testid="current-chord">
            {current && sound(current.label) ? (
              <ChordName name={sound(current.label)} mono={false} />
            ) : (
              "—"
            )}
          </span>
          <span className="mx-now-next">
            {upcoming && sound(upcoming.label) ? (
              <>
                <span className="mx-now-arrow">
                  → <ChordName name={sound(upcoming.label)} mono={false} />
                </span>
                <span>
                  in {chord.beats} {chord.beats === 1 ? "beat" : "beats"}
                </span>
              </>
            ) : (
              <span>
                {chords.length
                  ? "End of song"
                  : analysisWaiting
                    ? "Finding chords…"
                    : "No chords detected"}
              </span>
            )}
          </span>
        </div>
      </div>
      {small ? (
        <div className="mx-t-row2">
          {prev}
          {loopToggle}
          <button
            className="mx-practice-btn"
            aria-haspopup="dialog"
            onClick={() => setPracticeOpen(true)}
          >
            <SlidersHorizontal size={15} />
            <span className="mx-practice-text">
              <span>Practice</span>
              <small>{changed.length ? changed.join(" · ") : "Speed · pitch · count-in"}</small>
            </span>
          </button>
          {trail}
          <Sheet
            open={practiceOpen}
            onOpenChange={setPracticeOpen}
            title="Practice"
            className="mx-practice-sheet"
          >
            <div className="mx-practice-list">
              {practice}
              {click(true)}
            </div>
          </Sheet>
        </div>
      ) : (
        <>
          <div className="mx-transport-spacer" />
          <div className="mx-t-practice">
            {practice}
            {click(false)}
            {layout === "desktop" && <Meter />}
          </div>
        </>
      )}
    </div>
  );
}
