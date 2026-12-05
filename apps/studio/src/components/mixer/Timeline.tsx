/**
 * Ruler, sections, chords and the loop/playhead overlay. One beat map (from
 * the analysis + the project's grid nudge) drives every row; positions come
 * from the shared view window; live values (playhead, current section/chord)
 * are written straight to the DOM from the audio clock, never through React.
 */
import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import type { SongAnalysis } from "@core/web";
import { CircleHelp, Repeat } from "lucide-react";
import { useStudioStore } from "../../store/studioStore";
import { useClock } from "../../lib/animation";
import { ChordName } from "../brand/ChordName";
import { Hint } from "../Hint";
import {
  indexAt,
  loopBars,
  sectionNames,
  snapToBar,
  soundingChord,
  stepBar,
  signed,
  type BeatMap,
} from "./music";
import { useView, xOf, tOf } from "./view";

const MIN_LABEL_PX = 28;
/** Below this many px per chord the lane switches to per-section summaries (C1). */
const SUMMARY_BELOW_PX = 40;
/** Summary token slot (04: tokens sit 29 px apart). */
const TOKEN_PX = 29;
/** Chord glyphs in the summary lane are 7.12 px wide at 12 px; longer names get a wider slot. */
const TOKEN_CHAR_PX = 7.2;
const TOKEN_GAP_PX = 9;
const tokenSlot = (t: string) => Math.max(TOKEN_PX, Math.ceil([...t].length * TOKEN_CHAR_PX) + TOKEN_GAP_PX);
/** Ruler numerals hide within 10 px of the playhead cap (C2). */
const NUMERAL_CLEAR_PX = 10;

/** Measures the shared track column and publishes it to the view store. */
export function useTrackWidth() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => useView.getState().setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return ref;
}

function useWindow() {
  const start = useView((v) => v.start),
    end = useView((v) => v.end),
    width = useView((v) => v.width);
  return { start, end, width };
}

const visible = (a: number, b: number, v: { start: number; end: number }) =>
  b > v.start && a < v.end;

// --- Ruler -------------------------------------------------------------------

type Edge = "start" | "end";

export function Ruler({
  map,
  duration,
}: {
  map: BeatMap;
  duration: number;
}) {
  const track = useTrackWidth();
  const v = useWindow();
  const loop = useStudioStore((s) => s.project.loops[0]);
  const drag = useRef<{
    kind: "new" | Edge;
    t0: number;
    x0: number;
    moved: boolean;
    /** The loop before this drag, restored by Esc (05 · Loop handles). */
    before: typeof loop | undefined;
  } | null>(null);
  // Which handle shows its boundary hint: hover, focus or drag.
  const [hover, setHover] = useState<Edge | null>(null),
    [focus, setFocus] = useState<Edge | null>(null),
    [dragging, setDragging] = useState<Edge | null>(null);
  const hintEdge = dragging ?? focus ?? hover;

  const ticks = useMemo(() => {
    const out: { x: number; label?: string; major: boolean }[] = [];
    if (!v.width || v.end <= v.start) return out;
    const pxPerSec = v.width / (v.end - v.start);
    if (map.bars.length > 1) {
      const barSec = (map.bars[map.bars.length - 1]! - map.bars[0]!) / (map.bars.length - 1);
      const barPx = barSec * pxPerSec;
      // Numerals every 8 bars at full zoom (04): the stride whose gap is ≥ 90 px.
      const stride = [1, 2, 4, 8, 16, 32, 64].find((s) => s * barPx >= 90) || 128;
      const minor = barPx >= 5 ? 1 : Math.max(1, stride / 4);
      map.bars.forEach((t, i) => {
        if (t < v.start - barSec || t > v.end) return;
        if (i % stride === 0) out.push({ x: xOf(t, v), label: String(i + 1), major: true });
        else if (i % minor === 0) out.push({ x: xOf(t, v), major: false });
      });
      return out;
    }
    const step = [1, 2, 5, 10, 15, 30, 60].find((s) => s * pxPerSec >= 60) || 120;
    for (let t = 0; t <= duration; t += step)
      if (t >= v.start && t <= v.end)
        out.push({
          x: xOf(t, v),
          label: `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`,
          major: true,
        });
    return out;
  }, [map, v, duration]);

  // Numerals within 10 px of the playhead cap step aside (written to the DOM).
  const labels = useRef<HTMLDivElement>(null);
  useClock((time) => {
    const box = labels.current;
    if (!box) return;
    const x = xOf(time, useView.getState());
    box.querySelectorAll<HTMLElement>("[data-lx]").forEach((el) => {
      const left = Number(el.dataset.lx) + 4,
        right = left + Number(el.dataset.lw);
      const near = x > left - NUMERAL_CLEAR_PX && x < right + NUMERAL_CLEAR_PX;
      if ((el.dataset.near === "true") !== near) el.dataset.near = String(near);
    });
  });

  const timeAt = (e: PointerEvent) => {
    const rect = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(duration, tOf(e.clientX - rect.left, useView.getState())));
  };
  const setLoop = (startSec: number, endSec: number) => {
    if (endSec - startSec < 0.2) return;
    const current = useStudioStore.getState().project.loops[0];
    useStudioStore.getState().setLoop({
      id: current?.id || "custom-loop",
      startSec,
      endSec,
      enabled: true,
    });
  };
  const onDown = (e: PointerEvent<HTMLDivElement>, kind: "new" | Edge) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      kind,
      t0: timeAt(e),
      x0: e.clientX,
      moved: false,
      before: useStudioStore.getState().project.loops[0],
    };
    if (kind !== "new") setDragging(kind);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(e.clientX - d.x0) < 4) return;
    d.moved = true;
    // Snaps per bar, no easing (05 · Loop handles).
    const t = snapToBar(map, timeAt(e), duration);
    const l = useStudioStore.getState().project.loops[0];
    if (d.kind === "new") {
      const a = snapToBar(map, d.t0, duration);
      setLoop(Math.min(a, t), Math.max(a, t));
    } else if (l && d.kind === "start" && t < l.endSec) setLoop(t, l.endSec);
    else if (l && d.kind === "end" && t > l.startSec) setLoop(l.startSec, t);
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(null);
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    endDrag();
    if (d && !d.moved && d.kind === "new") useStudioStore.getState().seek(timeAt(e));
  };
  const handleKey = (edge: Edge) => (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && drag.current) {
      // Esc mid-drag restores the loop as it was.
      e.preventDefault();
      e.stopPropagation();
      const before = drag.current.before;
      endDrag();
      if (before) useStudioStore.getState().setLoop(before);
      return;
    }
    if (!loop) return;
    const dir = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    const n = dir * (e.shiftKey ? 4 : 1);
    if (edge === "start") {
      const t = stepBar(map, loop.startSec, n, duration);
      if (t < loop.endSec - 0.1) setLoop(t, loop.endSec);
    } else {
      const t = stepBar(map, loop.endSec, n, duration);
      if (t > loop.startSec + 0.1) setLoop(loop.startSec, t);
    }
  };
  const barOf = (t: number) =>
    map.bars.length ? map.bars.filter((b) => b <= t + 0.05).length || 1 : Math.round(t);
  const span = loop ? loopBars(map, loop.startSec, loop.endSec) : null;
  const hintText = (edge: Edge) =>
    edge === "start"
      ? ["Loop start", span ? `· bar ${span.from}` : `· ${loop!.startSec.toFixed(1)} s`]
      : ["Loop end", span ? `· after bar ${span.to}` : `· ${loop!.endSec.toFixed(1)} s`];

  return (
    <div className="mx-row mx-ruler">
      <span className="mx-row-label">
        {map.bars.length ? "Bars" : "Time"}
        <Hint label="Click to seek · drag to make a loop · L toggles it">
          <button type="button" className="mx-row-help" aria-label="How the ruler works">
            <CircleHelp size={14} aria-hidden="true" />
          </button>
        </Hint>
      </span>
      <div
        ref={track}
        className="mx-track"
        onPointerDown={(e) => onDown(e, "new")}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={endDrag}
      >
        <div ref={labels} className="mx-ticks">
          {ticks.map((t, i) => (
            <span
              key={i}
              className={t.major ? "mx-tick is-major" : "mx-tick"}
              style={{ transform: `translateX(${t.x}px)` }}
            >
              {t.label && (
                <span
                  className="mx-tick-label"
                  data-lx={t.x.toFixed(1)}
                  data-lw={t.label.length * 7}
                  data-near="false"
                >
                  {t.label}
                </span>
              )}
            </span>
          ))}
        </div>
        {loop?.enabled && (
          <>
            {(["start", "end"] as const).map((edge) => {
              const t = edge === "start" ? loop.startSec : loop.endSec;
              const x = xOf(t, v);
              const [lead, detail] = hintText(edge);
              return (
                <div key={edge} className="mx-loop-edge" style={{ transform: `translateX(${x}px)` }}>
                  <div
                    className={`mx-loop-handle is-${edge}`}
                    data-active={hintEdge === edge || undefined}
                    role="slider"
                    tabIndex={0}
                    aria-label={edge === "start" ? "Loop start" : "Loop end"}
                    aria-valuemin={1}
                    aria-valuemax={Math.max(1, map.bars.length + 1)}
                    aria-valuenow={barOf(t)}
                    aria-valuetext={`${lead} ${detail}`}
                    onPointerDown={(e) => onDown(e, edge)}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={endDrag}
                    onPointerEnter={() => setHover(edge)}
                    onPointerLeave={() => setHover((h) => (h === edge ? null : h))}
                    onFocus={() => setFocus(edge)}
                    onBlur={() => setFocus((f) => (f === edge ? null : f))}
                    onKeyDown={handleKey(edge)}
                  >
                    <span className="mx-grip" aria-hidden="true" />
                  </div>
                  {/* Boundary hint: in the ruler row, right of the handle (C2). */}
                  <span className="mx-loop-hint" data-show={hintEdge === edge || undefined} aria-hidden="true">
                    <b>{lead}</b> {detail}
                  </span>
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

// --- Sections ------------------------------------------------------------------

export function SectionsRow({
  analysis,
  map,
  duration,
  pending = false,
}: {
  analysis: SongAnalysis | null;
  map: BeatMap;
  duration: number;
  /** Analysis still on its way (stems before analysis). */
  pending?: boolean;
}) {
  const v = useWindow();
  const loop = useStudioStore((s) => s.project.loops[0]);
  const box = useRef<HTMLDivElement>(null),
    last = useRef(-2);
  const sections = analysis?.sections || [];
  const names = useMemo(() => sectionNames(sections), [sections]);
  useClock((time) => {
    const i = indexAt(sections, time);
    if (i === last.current) return;
    last.current = i;
    box.current
      ?.querySelectorAll<HTMLElement>("[data-section]")
      .forEach((el) => (el.dataset.current = String(Number(el.dataset.i) === i)));
  });
  useLayoutEffect(() => {
    last.current = -2;
  });
  const span = loop ? loopBars(map, loop.startSec, loop.endSec) : null;
  return (
    <div className="mx-row mx-sections">
      <span className="mx-row-label">Sections</span>
      <div className="mx-track" ref={box}>
        {sections.length ? (
          sections.map((s, i) => {
            if (!visible(s.startSec, s.endSec, v)) return null;
            const x0 = xOf(s.startSec, v),
              x1 = xOf(s.endSec, v);
            const startSec = snapToBar(map, s.startSec, duration),
              endSec = snapToBar(map, s.endSec, duration);
            const active =
              !!loop?.enabled &&
              Math.abs(loop.startSec - startSec) < 0.05 &&
              Math.abs(loop.endSec - endSec) < 0.05;
            return (
              <button
                key={i}
                data-section
                data-i={i}
                data-current={false}
                className="mx-section"
                aria-label={`Loop section ${s.label}`}
                aria-pressed={active}
                title={`${names[i]} · loop it`}
                style={{
                  transform: `translateX(${x0}px)`,
                  width: Math.max(0, x1 - x0 - 4),
                }}
                onClick={() => {
                  useStudioStore.getState().setLoop({
                    id: `section-${i}`,
                    startSec,
                    endSec: endSec > startSec ? endSec : s.endSec,
                    enabled: true,
                  });
                  useStudioStore.getState().seek(startSec);
                }}
              >
                <span>{names[i]}</span>
                {active && span && x1 - x0 > 150 && (
                  <span className="mx-loop-tag" aria-hidden="true">
                    <Repeat size={11} />
                    Bars {span.from}–{span.to}
                  </span>
                )}
              </button>
            );
          })
        ) : pending ? (
          <span className="mx-row-empty" data-pending>
            Finding chords and sections…
          </span>
        ) : (
          <span className="mx-row-empty">
            Sections weren’t detected. Drag the bar ruler to make a loop.
          </span>
        )}
      </div>
    </div>
  );
}

// --- Chords --------------------------------------------------------------------

type Chord = SongAnalysis["chords"][number];

/** "G♭ D♭ A♭ B♭m ×2": the section's progression, its repeat count and its tokens. */
function summarize(names: string[]) {
  const seq: string[] = [];
  for (const n of names) if (n && seq[seq.length - 1] !== n) seq.push(n);
  let period = seq.length;
  for (let p = 1; p <= seq.length / 2; p++)
    if (seq.every((n, i) => n === seq[i % p])) {
      period = p;
      break;
    }
  return { tokens: seq.slice(0, period), repeats: period ? Math.floor(seq.length / period) : 0 };
}

export function ChordsRow({
  analysis,
  semitones,
  preferFlats,
  duration,
  pending = false,
}: {
  analysis: SongAnalysis | null;
  /** Analysis still on its way (stems before analysis). */
  pending?: boolean;
  semitones: number;
  preferFlats: boolean;
  duration: number;
}) {
  const v = useWindow();
  const box = useRef<HTMLDivElement>(null),
    last = useRef(-2);
  const chords = analysis?.chords || [];
  const sound = (c: Chord) => soundingChord(c.label, semitones, preferFlats);
  // Full zoom on a long song: per-chord blocks get too thin to read, so each
  // section shows its progression instead, with the sounding chord as a real
  // block at its true beat position (C1).
  const typical = useMemo(() => {
    const d = chords.map((c) => c.endSec - c.startSec).sort((a, b) => a - b);
    return d[d.length >> 1] || 0;
  }, [chords]);
  const pxPerSec = v.width / Math.max(0.001, v.end - v.start);
  const summary = chords.length > 0 && typical * pxPerSec < SUMMARY_BELOW_PX;
  const [cur, setCur] = useState(-1);
  const apply = (i: number) =>
    box.current?.querySelectorAll<HTMLElement>("[data-chord]").forEach((el) => {
      const j = Number(el.dataset.i);
      el.dataset.rel =
        j < i ? "past" : j === i ? "current" : j === i + 1 ? "next" : j <= i + 4 ? "soon" : "far";
      el.setAttribute("aria-current", String(j === i));
    });
  useClock((time) => {
    const i = indexAt(chords, time);
    if (i === last.current) return;
    last.current = i;
    apply(i);
    if (summary) setCur(i);
  });
  // Re-apply after any re-render (zoom, transpose) so new nodes get their state.
  useLayoutEffect(() => {
    if (last.current >= -1) {
      apply(last.current);
      if (summary && cur !== last.current) setCur(last.current);
    }
  });

  const sections = useMemo(() => {
    const list = analysis?.sections?.length
      ? analysis.sections
      : [{ startSec: 0, endSec: duration, label: "" }];
    return list.map((s) => ({
      ...s,
      ...summarize(
        chords
          .filter((c) => c.startSec >= s.startSec - 0.05 && c.startSec < s.endSec - 0.05)
          .map(sound),
      ),
    }));
  }, [analysis, chords, duration, semitones, preferFlats]);

  let content: React.ReactNode;
  if (!chords.length)
    content = pending ? (
      <span className="mx-row-empty" data-pending aria-hidden="true" />
    ) : (
      <span className="mx-row-empty">Chords weren’t detected in this song.</span>
    );
  else if (summary) {
    const current = chords[cur];
    let nextIdx = cur + 1;
    while (nextIdx < chords.length && chords[nextIdx]!.label === "N") nextIdx++;
    const next = cur >= 0 ? chords[nextIdx] : undefined;
    const currentSection = current ? indexAt(sections, current.startSec) : -1;
    // The sounding chord's block sits at its real position; tokens under it step aside.
    const nowX = current ? xOf(current.startSec, v) : -1e9,
      nowW = current ? Math.max(TOKEN_PX, xOf(current.endSec, v) - nowX) : 0;
    const covered = (left: number, width = 22) => left + width > nowX - 2 && left < nowX + nowW + 2;
    content = (
      <>
        {sections.map((s, i) => {
          if (!visible(s.startSec, s.endSec, v)) return null;
          const x0 = xOf(s.startSec, v),
            w = Math.max(0, xOf(s.endSec, v) - x0 - 4);
          // Slots follow each name's width (Gsus4 needs more than G), so long
          // names never run into the next token.
          const lefts: number[] = [];
          let at = 5;
          for (const t of s.tokens) {
            lefts.push(at);
            at += tokenSlot(t);
          }
          const end = w - 5;
          const fits = (n: number, tail: number) => (n === 0 ? 5 : lefts[n - 1]! + tokenSlot(s.tokens[n - 1]!) - TOKEN_GAP_PX) + tail <= end;
          const repeatW = s.repeats > 1 ? 24 : 0;
          let shown = s.tokens.length;
          const cut = !fits(shown, repeatW);
          if (cut) {
            shown = 0;
            while (shown < s.tokens.length && fits(shown + 1, TOKEN_GAP_PX + 10)) shown++;
          }
          const tokens = s.tokens.slice(0, shown);
          const tailLeft = shown ? lefts[shown - 1]! + tokenSlot(tokens[shown - 1]!) : 5;
          const ellipsis = cut && fits(shown, TOKEN_GAP_PX + 10);
          return (
            <div
              key={i}
              className="mx-chord-sum"
              data-current={i === currentSection || undefined}
              style={{ transform: `translateX(${x0}px)`, width: w }}
              aria-hidden="true"
            >
              {tokens.map((t, j) => (
                <span
                  key={j}
                  className="mx-chord-token"
                  data-covered={covered(x0 + lefts[j]!, tokenSlot(t) - TOKEN_GAP_PX) || undefined}
                  style={{ left: lefts[j] }}
                >
                  <ChordName name={t} />
                </span>
              ))}
              {ellipsis && (
                <span className="mx-chord-token" style={{ left: tailLeft }}>
                  …
                </span>
              )}
              {s.repeats > 1 && !cut && (
                <span
                  className="mx-chord-repeat"
                  data-covered={covered(x0 + tailLeft) || undefined}
                  style={{ left: tailLeft }}
                >
                  ×{s.repeats}
                </span>
              )}
            </div>
          );
        })}
        {current && sound(current) && visible(current.startSec, current.endSec, v) && (
          <button
            className="mx-chord-now"
            style={{ transform: `translateX(${nowX}px)`, minWidth: nowW }}
            aria-label={`${sound(current)}, now playing`}
            tabIndex={-1}
            onClick={() => useStudioStore.getState().seek(current.startSec)}
          >
            <ChordName name={sound(current)} />
          </button>
        )}
        {next && visible(next.startSec, next.startSec, v) && (
          <span
            className="mx-chord-onset"
            style={{ transform: `translateX(${xOf(next.startSec, v)}px)` }}
            aria-hidden="true"
          />
        )}
      </>
    );
  } else
    content = chords.map((c, i) => {
      if (!visible(c.startSec, c.endSec, v)) return null;
      const x0 = xOf(c.startSec, v),
        x1 = xOf(c.endSec, v),
        w = x1 - x0;
      const name = sound(c);
      return (
        <button
          key={i}
          data-chord
          data-i={i}
          data-rel="far"
          data-alt={i % 2 === 1}
          data-narrow={w < MIN_LABEL_PX}
          className="mx-chord"
          tabIndex={-1}
          aria-label={name ? `${name}, seek here` : "No chord, seek here"}
          style={{ transform: `translateX(${x0}px)`, width: Math.max(0, w - 1) }}
          onClick={() => useStudioStore.getState().seek(c.startSec)}
        >
          {/* Spans narrower than 28 px stay unlabelled, except the
              current chord, whose chip may overhang its neighbours. */}
          {name && <ChordName name={name} className="mx-chord-label" />}
        </button>
      );
    });

  return (
    <div className="mx-row mx-chords" data-summary={summary || undefined}>
      <span className="mx-row-label">
        Chords
        {semitones ? <span className="mx-row-label-st">{signed(semitones)} st</span> : null}
      </span>
      <div className="mx-track" ref={box}>
        {content}
      </div>
    </div>
  );
}

// --- Overlay: loop band + dashed guides, playhead --------------------------------

export function TimelineOverlay({ duration }: { analysis?: SongAnalysis | null; duration: number }) {
  const v = useWindow();
  const loop = useStudioStore((s) => s.project.loops[0]);
  const head = useRef<HTMLDivElement>(null);
  useClock((time) => {
    const el = head.current;
    if (!el) return;
    const x = xOf(time, useView.getState());
    el.style.transform = `translateX(${x}px)`;
    el.style.opacity = x < -2 || x > useView.getState().width + 2 ? "0" : "1";
    el.dataset.time = time.toFixed(3);
  });
  const a = loop ? xOf(loop.startSec, v) : 0,
    b = loop ? xOf(loop.endSec, v) : 0;
  return (
    <div className="mx-overlay" aria-hidden="true">
      {loop?.enabled && duration > 0 && (
        <>
          <div
            className="mx-loop-band"
            style={{ transform: `translateX(${a}px)`, width: Math.max(0, b - a) }}
          />
          {/* Loop guides are 1 px dashed; the playhead stays solid (C2). */}
          <span className="mx-loop-guide" style={{ transform: `translateX(${a}px)` }} />
          <span className="mx-loop-guide" style={{ transform: `translateX(${b}px)` }} />
        </>
      )}
      <div ref={head} className="mx-playhead" data-playhead data-time="0">
        <span className="mx-playhead-knockout" />
        <span className="mx-playhead-head" />
      </div>
    </div>
  );
}
