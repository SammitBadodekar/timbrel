import type React from "react";
import type { DemoMode } from "./DemoShell";
import { Check, FileAudio, LoaderCircle } from "lucide-react";
import { Button } from "../stageshow/kit/controls/Button";
import { Collapse } from "../stageshow/kit/motion/Collapse";
import { Stage } from "../stageshow/kit/stage";
import { States } from "../stageshow/kit/motion/States";
import { Window } from "../stageshow/kit/window";
import type { Act } from "../stageshow/kit/act";
import { useTouch } from "./useTouch";
import { STEM_NAME, hue, laneWavePath, type Stem } from "./shared";
import "./look.css";
import "./split.css";

/*
 * Demo 1, Split: the page's proof. One song, picked and split in one window.
 * The order reads upload → choose → separate.
 *
 * Beats
 *  1. Night drive.mp3 uploads (~600ms): its rail fills and the grey mix
 *     waveform unrolls. The file and its waveform hold alone (~550ms).
 *  2. The picker rises in above them with six stems already picked. One tap
 *     on Strings makes seven: the meter crosses the 6|7 tick, and the
 *     summary swaps, whole, to "7 stems · counts as 2 songs". That one line
 *     holds for 900ms before anything else happens.
 *  3. Separate: the button turns to "Separating…" and a stem-coloured scan
 *     line sweeps the mix under a shimmering "Separating" label.
 *  4. Payoff, with no dead frame: the picker folds into its summary row
 *     (300ms) while, from the same instant, the mix flies apart into eight
 *     lanes from its centre line (400ms, 40ms apart), each taking its stem's
 *     colour. The button settles into a quiet "Split complete" status.
 *  5. The cursor leaves the frame. The result holds; Replay and "See the
 *     mixer" sit above the stage, outside the app.
 *
 * Real strings: the song, the upload, the question, stem names, the tier
 * rule, the summary and the status.
 */

type Phase = "upload" | "file" | "pick" | "busy" | "done";
type S = { phase: Phase; up: boolean; picked: Stem[] };

const START: Stem[] = ["vocals", "drums", "bass", "guitar", "piano", "synth"];
const CHIPS: Stem[] = ["vocals", "drums", "bass", "guitar", "piano", "synth", "strings"];
const CHIP_ROWS_COMPACT: Stem[][] = [
  ["vocals", "drums", "bass"],
  ["guitar", "piano", "synth"],
  ["strings"],
];
const LANES: Stem[] = ["vocals", "drums", "bass", "guitar", "piano", "synth", "strings", "other"];

const initial: S = { phase: "upload", up: false, picked: START };
const POSTER: S = { phase: "done", up: true, picked: [...START, "strings"] };

/** 7–12 stems count as two songs against the month's allowance. */
const songs = (n: number) => (n > 6 ? 2 : 1);

/** Geometry per layout, in body pixels (the window's content box). */
const GEO = {
  wide: { lanesTop: 150, pitch: 34, laneH: 30, mixTop: 244, mixH: 176, labelH: 0, waveW: 640, nameW: 136 },
  compact: { lanesTop: 136, pitch: 36, laneH: 31, mixTop: 316, mixH: 112, labelH: 24, waveW: 194, nameW: 100 },
} as const;

async function script(a: Act<S>) {
  const compact = a.layout === "compact";
  await a.wait(400);
  a.mark("upload");
  await a.set({ up: true });
  // The rail fills and the mix unrolls (600ms)...
  await a.wait(620);
  // ...then the file and its waveform hold alone.
  await a.set({ phase: "file" });
  await a.wait(560);

  a.mark("choose");
  await a.set({ phase: "pick" });
  await a.wait(650);

  a.mark("pick");
  await a.click({ at: "chip-strings", x: 0.82, y: 0.6 });
  await a.set((s) => ({ picked: [...s.picked, "strings"] }));
  // "7 stems · counts as 2 songs" holds as one line before anything else moves.
  await a.wait(900);

  a.mark("separate");
  await a.click({ at: "go", x: 0.8, y: 0.6 });
  await a.set({ phase: "busy" });
  // Ease off the button, onto empty card surface beside it.
  void a.move({ at: "go", x: 0.5, y: compact ? 1.45 : 1.5 });
  await a.wait(1750);

  a.mark("split");
  // The picker folds and the mix flies apart on the same clock.
  await a.set({ phase: "done" });
  await a.wait(500);
  // Out of the held frame.
  await a.move(compact ? { x: 400, y: 520 } : { x: 860, y: 560 }, { duration: 700 });
}

export default function Scene({ mode }: { mode: DemoMode }) {
  const touch = useTouch();
  return (
    <Stage<S>
      width={800}
      height={500}
      compact={{ below: 600, width: 358, height: 460 }}
      theme="dark"
      palette="mono"
      play="once"
      initial={initial}
      poster={mode === "poster" ? POSTER : undefined}
      script={mode === "play" ? script : undefined}
      cursor={{
        at: { wide: { x: 560, y: 120 }, compact: { x: 300, y: 112 } },
        style: touch ? "touch" : "real",
        ripple: touch,
        idle: false,
      }}
      className="tb-stage sp"
    >
      {(s, _rect, layout) => {
        const compact = layout === "compact";
        const g = GEO[layout];
        const n = s.picked.length;
        const done = s.phase === "done";
        const shown = s.phase !== "upload" && s.phase !== "file";
        const mixMid = g.mixTop + g.labelH + (g.mixH - g.labelH) / 2 - g.lanesTop;
        return (
          <Frame compact={compact}>
            <div className="sp-body" data-phase={s.phase} data-crop="">
              <div className="sp-head">
                <div className="sp-title">
                  Night drive <span>Your upload</span>
                </div>
                <div className="sp-meta tb-mono">3:48 · 92 bpm · A min</div>
              </div>

              <section className="sp-card" data-shown={shown || undefined}>
                <Collapse open={!done} className="sp-fold">
                  <div className="sp-pick">
                    <div className="sp-ask-row">
                      <div className="sp-ask">What do you want to hear?</div>
                      {!compact && <Tiers n={n} />}
                    </div>
                    <div className="sp-chips">
                      {(compact ? CHIP_ROWS_COMPACT : [CHIPS]).map((row, r) => (
                        <div key={r} className="sp-chip-row">
                          {row.map((stem) => {
                            const on = s.picked.includes(stem);
                            return (
                              <span
                                key={stem}
                                className="sp-chip"
                                data-on={on || undefined}
                                data-target={`chip-${stem}`}
                                data-cursor="pointer"
                                style={hue(stem)}
                              >
                                <i className="sp-dot" />
                                {STEM_NAME[stem]}
                                <span className="sp-check" aria-hidden="true">
                                  <Check size={12} strokeWidth={2.5} />
                                </span>
                              </span>
                            );
                          })}
                          {compact && r === CHIP_ROWS_COMPACT.length - 1 && (
                            <span className="sp-chip sp-chip--more">+ 53 more</span>
                          )}
                        </div>
                      ))}
                    </div>
                    {compact && <Tiers n={n} />}
                    <div className="sp-meter" aria-hidden="true">
                      {Array.from({ length: 12 }, (_, i) => (
                        <span
                          key={i}
                          className="sp-seg"
                          data-on={i < n || undefined}
                          style={i < n ? hue(s.picked[i]!) : undefined}
                        />
                      ))}
                      <span className="sp-tick" />
                    </div>
                  </div>
                </Collapse>
                <div className="sp-foot">
                  <States
                    align="start"
                    className="sp-summary"
                    value={n > 6 ? "two" : "one"}
                    states={{
                      one: <Summary n={6} />,
                      two: <Summary n={7} />,
                    }}
                  />
                  <Button
                    variant={done ? "ghost" : "primary"}
                    size="large"
                    className="sp-go"
                    data-done={done || undefined}
                    data-target="go"
                    data-cursor={done ? undefined : "pointer"}
                  >
                    <States
                      value={s.phase === "busy" ? "busy" : done ? "done" : "pick"}
                      states={{
                        pick: <span className="sp-go-label">Separate</span>,
                        busy: (
                          <span className="sp-go-label sp-go-label--start">
                            <LoaderCircle size={14} strokeWidth={2.25} className="sp-spin" />
                            Separating…
                          </span>
                        ),
                        done: (
                          <span className="sp-go-label sp-go-label--status">
                            <Check size={14} strokeWidth={2.5} />
                            Split complete
                          </span>
                        ),
                      }}
                    />
                  </Button>
                </div>
              </section>

              <div
                className="sp-lanes"
                data-up={s.up || undefined}
                data-alone={!shown || undefined}
                style={
                  {
                    top: g.lanesTop,
                    ["--name-w" as string]: `${g.nameW}px`,
                    ["--mix-top" as string]: `${g.mixTop - g.lanesTop}px`,
                    ["--mix-h" as string]: `${g.mixH}px`,
                  } as React.CSSProperties
                }
              >
                {/* The mix's own column: the upload, then its label and the job's status. */}
                <div className="sp-mixlabel" aria-hidden={done || undefined}>
                  <States
                    align="start"
                    value={!s.up || s.phase === "upload" || s.phase === "file" ? "upload" : s.phase === "busy" ? "busy" : "mix"}
                    states={{
                      upload: (
                        <div className="sp-upload">
                          <span className="sp-file">
                            <FileAudio size={14} strokeWidth={2} />
                            Night drive.mp3
                          </span>
                          <span className="sp-uprail">
                            <span />
                          </span>
                        </div>
                      ),
                      mix: (
                        <div className="sp-upload">
                          <span className="sp-mixname">Original mix</span>
                          <span className="sp-mixsub tb-mono">3:48</span>
                        </div>
                      ),
                      busy: (
                        <div className="sp-upload">
                          <span className="sp-shimmer">Separating…</span>
                          <span className="sp-mixsub">about a minute</span>
                        </div>
                      ),
                    }}
                  />
                </div>
                <div className="sp-scan" data-on={s.phase === "busy" || undefined} />

                {LANES.map((stem, i) => {
                  const top = i * g.pitch;
                  const dy = mixMid - (top + g.laneH / 2);
                  return (
                    <div
                      key={stem}
                      className="sp-lane"
                      data-on={done || undefined}
                      style={
                        {
                          ...hue(stem),
                          top,
                          height: g.laneH,
                          ["--dy" as string]: `${dy}px`,
                          ["--i" as string]: i,
                        } as React.CSSProperties
                      }
                    >
                      <span className="sp-lane-name">
                        {STEM_NAME[stem]}
                        {stem === "other" && <em>remaining audio</em>}
                      </span>
                      <span className="sp-lane-wave">
                        <svg width={g.waveW} height={g.laneH} viewBox={`0 0 ${g.waveW} ${g.laneH}`} aria-hidden="true">
                          <path
                            d={laneWavePath(stem, g.waveW, g.laneH, { step: compact ? 3 : 4, bars: compact ? 7 : 8, swellAt: compact ? 3.5 : 4 })}
                            stroke="currentColor"
                            strokeWidth={compact ? 1.6 : 2}
                            strokeLinecap="round"
                          />
                        </svg>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </Frame>
        );
      }}
    </Stage>
  );
}

/** The summary, as one line that swaps whole: "7 stems · counts as 2 songs". */
function Summary({ n }: { n: number }) {
  const cost = songs(n);
  return (
    <span className="sp-summary-line">
      <b className="tb-mono">{n}</b> stems<span className="sp-sep"> · </span>counts as <b className="tb-mono">{cost}</b>{" "}
      {cost === 1 ? "song" : "songs"}
    </span>
  );
}

function Tiers({ n }: { n: number }) {
  return (
    <div className="sp-tiers">
      <span data-on={n <= 6 || undefined}>
        <span className="tb-mono">1–6</span> stems · <span className="tb-mono">1</span> song
      </span>
      <span data-on={n > 6 || undefined}>
        <span className="tb-mono">7–12</span> · <span className="tb-mono">2</span> songs
      </span>
    </div>
  );
}

/**
 * Wide: the web app in a browser window, running off the stage. Compact: the
 * same screen as an app panel 12px in from the stage, running off the bottom
 * (the framing every demo shares at phone width).
 */
function Frame({ compact, children }: { compact: boolean; children: React.ReactNode }) {
  if (compact) return <div className="tb-panel sp-win">{children}</div>;
  return (
    <Window url="studio.timbrel.samz.in" urlShape="pill" className="sp-win tb-win">
      {children}
    </Window>
  );
}
