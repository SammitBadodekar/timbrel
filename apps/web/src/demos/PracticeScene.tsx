import { useLayoutEffect, useRef, useState } from "react";
import type { DemoMode } from "./DemoShell";
import type React from "react";
import { Pause, Repeat, SkipBack } from "lucide-react";
import { Button } from "../stageshow/kit/controls/Button";
import { Segmented } from "../stageshow/kit/controls/Segmented";
import { Roll } from "../stageshow/kit/motion/Roll";
import { States } from "../stageshow/kit/motion/States";
import { Stage } from "../stageshow/kit/stage";
import { Window } from "../stageshow/kit/window";
import type { Act } from "../stageshow/kit/act";
import { useTouch } from "./useTouch";
import { STEM_NAME, hue, laneWavePath, type Stem } from "./shared";
import "./look.css";
import "./practice.css";

/*
 * Demo 2, Practice. The studio's mixer, already playing in the chorus.
 * Five of the eight tracks from the Split demo show, in the same order and
 * with the same envelopes.
 *
 * Beats
 *  1. Solo the bass: the other lanes dim over 150ms.
 *  2. Click Chorus: the loop grows from the section's left edge (250ms) and
 *     the section and the transport both read "Loop · Chorus".
 *  3. One click on 80%: speed and tempo change together. The tempo swaps
 *     92 → 74 whole (150ms) in a fixed cell, and "· orig 92" fades in.
 *     74 bpm is on screen for well over 700ms before the wrap.
 *  4. Payoff: the playhead, moving at the tempo shown (one clock for the
 *     playhead and the timecode), reaches bar 13 and wraps back to bar 9;
 *     the loop's left edge lights for 150ms as it lands. The chord cue
 *     counts down beside the chords. The result holds.
 *
 * The playhead never strikes through text: its line runs only through the
 * lanes, with its cap alone in the ruler above the bar numbers.
 *
 * Real strings: song, track count, key, tempo, section and chord names,
 * stem names, the time, the cue, Loop, Speed.
 */

type S = {
  t: number; // playhead, in bars (1-based)
  wrap: boolean; // the frame the loop sends the playhead back
  wraps: number;
  solo: Stem | null;
  loop: boolean;
  speed: number;
};

const BPM = 92;
const BARS = 20;
const LOOP = { from: 9, to: 13 };
const SECTIONS = [
  { name: "Intro", from: 1, to: 5 },
  { name: "Verse", from: 5, to: 9 },
  { name: "Chorus", from: 9, to: 13 },
  { name: "Verse 2", from: 13, to: 17 },
  { name: "Chorus 2", from: 17, to: 21 },
];
const CHORDS = ["Am", "F", "C", "G"];
const LANES: Stem[] = ["vocals", "drums", "bass", "guitar", "piano"];
const SPEEDS = [60, 80, 100];

const initial: S = { t: 11.0, wrap: false, wraps: 0, solo: null, loop: false, speed: 100 };
const POSTER: S = { t: 11.55, wrap: false, wraps: 1, solo: "bass", loop: true, speed: 80 };

const GEO = {
  wide: { bar: 44, head: 150, laneH: 41, wave: 30 },
  compact: { bar: 26, head: 96, laneH: 37, wave: 22 },
} as const;

/** Song time at the playhead: bars at the song's own 92 bpm. */
const clockOf = (t: number) => {
  const sec = ((t - 1) * 4 * 60) / BPM;
  const m = Math.floor(sec / 60);
  return `${m}:${(sec - m * 60).toFixed(1).padStart(4, "0")}`;
};

/** The chord cue: the next chord, and how many beats until it. */
const cueOf = (t: number) => {
  const bar = Math.floor(t - 1);
  const beats = Math.max(1, Math.ceil((1 - (t - 1 - bar)) * 4));
  return { next: CHORDS[(bar + 1) % 4]!, beats };
};

async function script(a: Act<S>) {
  // The transport: the playhead moves at the tempo on screen (92 bpm × speed,
  // four beats to the bar) and wraps at the loop's end.
  const running = true;
  let wrapped = false;
  const STEP = 50;
  const transport = (async () => {
    while (running) {
      await a.wait(STEP);
      a.put((s) => {
        let t = s.t + (STEP / 1000) * (BPM / 60 / 4) * (s.speed / 100);
        let wrap = false;
        if (s.loop && t >= LOOP.to) {
          t = LOOP.from + (t - LOOP.to);
          wrap = true;
          wrapped = true;
        }
        return { t, wrap, wraps: wrap ? s.wraps + 1 : s.wraps };
      });
    }
  })();
  // Stopping the stage before the script reaches `await transport` rejects this
  // with nobody listening; the awaited beats already end the script.
  transport.catch(() => {});

  await a.wait(400);
  a.mark("solo");
  await a.click({ at: "solo-bass", x: 0.8, y: 0.82 });
  await a.set({ solo: "bass" });
  await a.wait(300);

  a.mark("loop");
  await a.click({ at: "sec-chorus", x: 0.86, y: 0.6 });
  await a.set({ loop: true });
  await a.wait(300);

  a.mark("speed");
  await a.click({ at: "speed-80", x: 0.5, y: 0.78 });
  await a.set({ speed: 80 });
  // Rest just under the control it changed, clear of its words.
  void a.move({ at: "speed-80", x: 0.5, y: 1.9 });

  // Hold through the wrap at bar 13 and a little past it.
  for (let i = 0; i < 120; i++) {
    await a.wait(50);
    if (wrapped) break;
  }
  a.mark("wrap");
  // The app keeps looping the chorus at 74 bpm for as long as it's in view;
  // the stage stops it off screen.
  await transport;
}

export default function Scene({ mode }: { mode: DemoMode }) {
  const touch = useTouch();
  return (
    <Stage<S>
      width={800}
      height={500}
      compact={{ below: 600, width: 358, height: 400 }}
      theme="dark"
      palette="mono"
      play="once"
      initial={initial}
      poster={mode === "poster" ? POSTER : undefined}
      script={mode === "play" ? script : undefined}
      cursor={{
        at: { wide: { x: 470, y: 74 }, compact: { x: 300, y: 70 } },
        style: touch ? "touch" : "real",
        ripple: touch,
        idle: false,
      }}
      className="tb-stage pr"
    >
      {(s, _rect, layout) => {
        const { bar, head, laneH, wave } = GEO[layout];
        const compact = layout === "compact";
        const x = (t: number) => (t - 1) * bar;
        const width = BARS * bar;
        const chordIndex = Math.floor(s.t - 1);
        const tempo = Math.round((BPM * s.speed) / 100);
        const cue = cueOf(s.t);
        const visibleBars = 13;
        // Compact crops the timeline to start at bar 6, so the chorus sits in view.
        const first = compact ? 6 : 1;
        const off = x(first);
        const shown = (i: number) => i + 1 >= first && i < visibleBars;
        return (
          <Frame compact={compact}>
            <div className="pr-head">
              <div className="pr-title-block">
                <div className="pr-title">Night drive</div>
                <div className="pr-sub">{compact ? "5 of 8 tracks" : "Showing 5 of 8 tracks"}</div>
              </div>
              <div className="pr-stats">
                {compact ? (
                  <div className="pr-stat pr-stat--inline">
                    <b className="tb-mono">A min</b>
                    <span className="pr-dot">·</span>
                    <b className="tb-mono">
                      <span className="pr-orig" data-on={s.speed !== 100 || undefined}>
                        {BPM}
                      </span>{" "}
                      <Tempo value={tempo} />{" "}
                      bpm
                    </b>
                  </div>
                ) : (
                  <>
                    <div className="pr-stat">
                      <span>Key</span>
                      <b className="tb-mono">A min</b>
                    </div>
                    <div className="pr-stat pr-stat--tempo">
                      <span>
                        Tempo <em data-on={s.speed !== 100 || undefined}>· orig {BPM}</em>
                      </span>
                      <b className="tb-mono">
                        <Tempo value={tempo} />{" "}
                        bpm
                      </b>
                    </div>
                    <div className="pr-stat">
                      <span>Meter</span>
                      <b className="tb-mono">4/4</b>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="pr-grid" style={{ ["--head" as string]: `${head}px`, ["--lane-h" as string]: `${laneH}px` } as React.CSSProperties}>
              {/* Lane headers */}
              <div className="pr-labels">
                <div className="pr-rowlabel">Bars</div>
                <div className="pr-rowlabel">Sections</div>
                <div className="pr-rowlabel pr-cue">
                  {compact ? (
                    <span className="pr-cue-line">
                      <span>Next · </span>
                      <b className="pr-next">{cue.next}</b>
                    </span>
                  ) : (
                    <span className="pr-cue-line">
                      <span>Next · </span>
                      <b className="pr-next" data-chord={cue.next}>
                        {cue.next}{" "}
                      </b>
                      <span>in </span>
                      <b className="tb-mono pr-beats">{cue.beats} </b>
                      <span className="pr-beat-word">{cue.beats === 1 ? "beat" : "beats"}</span>
                    </span>
                  )}
                </div>
                {LANES.map((stem) => (
                  <div key={stem} className="pr-lanehead" style={hue(stem)} data-dim={(s.solo && s.solo !== stem) || undefined}>
                    <span className="pr-lanename">{STEM_NAME[stem]}</span>
                    <span className="pr-sm">
                      <span className="pr-btn" data-on={s.solo === stem || undefined} data-target={`solo-${stem}`} data-cursor="pointer">
                        S
                      </span>
                      {!compact && <span className="pr-btn">M</span>}
                    </span>
                  </div>
                ))}
              </div>

              {/* Timeline */}
              <div className="pr-timeline" data-crop="">
                <div className="pr-track" style={{ width, transform: off ? `translateX(${-off}px)` : undefined }}>
                  <div className="pr-ruler">
                    {Array.from({ length: BARS }, (_, i) => (
                      <span key={i} className="pr-barno tb-mono" style={{ left: x(i + 1) }}>
                        {!shown(i) || (compact && i % 2 === 1) ? "" : i + 1}
                      </span>
                    ))}
                  </div>
                  <div className="pr-sections">
                    {SECTIONS.map((sec) => (
                      <span
                        key={sec.name}
                        className="pr-section"
                        data-on={(s.loop && sec.name === "Chorus") || undefined}
                        data-target={sec.name === "Chorus" ? "sec-chorus" : undefined}
                        data-cursor={sec.name === "Chorus" ? "pointer" : undefined}
                        style={{
                          left: x(sec.from) + 2,
                          width: (sec.to - sec.from) * bar - 4,
                          // A section that starts left of the crop shows its name at the crop's edge.
                          paddingLeft: sec.from < first && sec.to > first ? x(first) - x(sec.from) + 4 : undefined,
                          boxSizing: "border-box",
                        }}
                      >
                        {sec.from > LOOP.to ? (
                          ""
                        ) : sec.name === "Chorus" ? (
                          <States
                            align="start"
                            className="pr-sec-label"
                            value={s.loop ? "loop" : "plain"}
                            states={{ plain: <span>Chorus</span>, loop: <span>Loop · Chorus</span> }}
                          />
                        ) : (
                          <SectionName name={sec.name} fade={compact ? 22 : 0} />
                        )}
                      </span>
                    ))}
                  </div>
                  <div className="pr-chords">
                    {Array.from({ length: BARS }, (_, i) => (
                      <span
                        key={i}
                        className="pr-chord tb-mono"
                        data-on={i === chordIndex || undefined}
                        style={{ left: x(i + 1) + 4, width: bar - 8 }}
                      >
                        {shown(i) ? CHORDS[i % 4] : ""}
                      </span>
                    ))}
                  </div>
                  {LANES.map((stem) => (
                    <div key={stem} className="pr-lane" style={hue(stem)} data-dim={(s.solo && s.solo !== stem) || undefined}>
                      <svg width={width} height={wave} viewBox={`0 0 ${width} ${wave}`} aria-hidden="true">
                        <path
                          d={laneWavePath(stem, width, wave, { step: compact ? 3 : 4, bars: BARS, swellAt: 4, sections: [0.55, 0.55, 0.8, 0.8, 1, 1, 0.8, 0.8, 1, 1] })}
                          stroke="var(--hue)"
                          strokeWidth={compact ? 1.5 : 2}
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                  ))}

                  {/* Loop region over the chorus: grows from the section's left edge. */}
                  <div
                    className="pr-loop"
                    data-on={s.loop || undefined}
                    data-wrap={s.wraps ? (s.wraps % 2 ? "odd" : "even") : undefined}
                    style={{ left: x(LOOP.from), width: (LOOP.to - LOOP.from) * bar + 1 }}
                  />

                  {/* Playhead */}
                  <div
                    className="pr-playhead"
                    data-snap={s.wrap || undefined}
                    data-out={(s.loop && s.t > LOOP.to - 0.05) || undefined}
                    data-wrap={s.wraps % 2 ? "odd" : "even"}
                    style={{ transform: `translateX(${x(s.t)}px)` }}
                  />
                </div>
              </div>
            </div>

            <div className="pr-dock">
              <span className="pr-round pr-round--small">
                <SkipBack size={14} strokeWidth={2.25} />
              </span>
              <span className="pr-round pr-play">
                <Pause size={16} strokeWidth={2.5} fill="currentColor" />
              </span>
              <div className="pr-time">
                <b className="tb-mono">{clockOf(s.t)}</b>
                {!compact && <span className="tb-mono">/ 3:48</span>}
              </div>
              {!compact && (
                <Button size="large" className="pr-loopbtn" data-on={s.loop || undefined} icon={<Repeat size={14} strokeWidth={2.25} />}>
                  <Roll variant="fade">{s.loop ? "Loop · Chorus" : "Loop"}</Roll>
                </Button>
              )}
              <div className="pr-speed">
                {!compact && <span className="pr-group-label">Speed</span>}
                <Segmented
                  className="pr-seg"
                  items={SPEEDS.map((v) => (
                    <span className="tb-mono" key={v}>
                      {v}%
                    </span>
                  ))}
                  value={SPEEDS.indexOf(s.speed)}
                  targets={SPEEDS.map((v) => `speed-${v}`)}
                  cursor="pointer"
                />
              </div>
            </div>
          </Frame>
        );
      }}
    </Stage>
  );
}

/** The tempo swaps whole (150ms) in a fixed two-digit cell: no partial numerals. */
function Tempo({ value }: { value: number }) {
  return (
    <span className="pr-num">
      <States align="end" value={String(value)} states={{ "92": <span>92</span>, "74": <span>74</span> }} />
    </span>
  );
}

/**
 * A section's name, whole or not at all. The timeline is cropped (and, on a
 * phone, fades over its last 22px), so a section near the crop can show only
 * part of its span. If the full name doesn't fit inside the part that shows,
 * the name is hidden rather than clipped to "Vers".
 */
function SectionName({ name, fade }: { name: string; fade: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const label = ref.current;
    const section = label?.parentElement;
    const timeline = label?.closest<HTMLElement>(".pr-timeline");
    if (!label || !section || !timeline) return;
    const measure = () => {
      const t = timeline.getBoundingClientRect();
      if (!timeline.offsetWidth) return;
      const scale = t.width / timeline.offsetWidth;
      const sec = section.getBoundingClientRect();
      const text = label.getBoundingClientRect();
      // 4px of air between the name's end and whatever ends its span.
      const right = Math.min(sec.right, t.right - fade * scale) - 4 * scale;
      setFits(text.left >= t.left && text.right <= right);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(timeline);
    return () => ro.disconnect();
  }, [fade]);
  return (
    <span ref={ref} className="pr-sec-name" data-hidden={fits ? undefined : ""}>
      {name}
    </span>
  );
}

/** Wide: the web app in a browser window. Compact: the app panel every demo shares. */
function Frame({ compact, children }: { compact: boolean; children: React.ReactNode }) {
  if (compact) return <div className="tb-panel pr-win pr-body">{children}</div>;
  return (
    <Window url="studio.timbrel.de" urlShape="pill" className="pr-win tb-win" body={{ className: "pr-body" }}>
      {children}
    </Window>
  );
}
