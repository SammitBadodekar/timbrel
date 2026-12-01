import type React from "react";
import type { DemoMode } from "./DemoShell";
import { Check, ClipboardPaste, ExternalLink, Link2, Plus, Split } from "lucide-react";
import { Bar, Window } from "../stageshow/kit/window";
import { Button } from "../stageshow/kit/controls/Button";
import { Collapse } from "../stageshow/kit/motion/Collapse";
import { Kbd } from "../stageshow/kit/parts/Kbd";
import { Stage } from "../stageshow/kit/stage";
import { States } from "../stageshow/kit/motion/States";
import type { Act } from "../stageshow/kit/act";
import { useTouch } from "./useTouch";
import { MonoCover, STEM_NAME, Wave, hue, type Stem } from "./shared";
import "./look.css";
import "./link.css";

/*
 * Demo 3, Spotify link. The library, framed at about 70% of the stage and
 * centred on its header and the new row.
 *
 * Beats
 *  1. "Paste a Spotify link" opens a small tray from the button (250ms).
 *  2. The link goes in: on a desktop ⌘V shows as keycaps 8px under the URL
 *     field; on a phone, a tap on "Paste link".
 *  3. Import: the tray closes toward where the song will land (150ms) and a
 *     new row opens at the top of the library (card-resize, 300ms), pushing
 *     the whole song cards down.
 *  4. The row resolves: the cover crossfades in from its skeleton (400ms),
 *     "Slow Season · Harbor Lights", "Matched on Spotify", "Ready to split",
 *     and Choose stems, the one primary action. The count reads 25 songs,
 *     and the library behind folds into one muted "Recent songs" strip.
 *  5. The match holds (~700ms), then Choose stems is pressed (its chevron
 *     turns up) and the picker grows from the row (280ms): "Stems selected",
 *     with Separate emphasised. The cursor rests on Separate.
 *
 * No song card is ever cut by the frame: whole cards, then the strip.
 *
 * Real strings: the library title and count, the two header buttons, the
 * tray, the link, the matched song, the strip and the picker.
 */

type Phase = "idle" | "tray" | "pasted" | "importing" | "ready" | "picker";
type S = { phase: Phase; hud: boolean };

const LINK = "open.spotify.com/track/5mQ3kFvEw1o9";
const initial: S = { phase: "idle", hud: false };
const POSTER: S = { phase: "ready", hud: false };

const PICKS: Stem[] = ["vocals", "drums", "bass", "guitar"];
const LIBRARY: { stems: Stem[]; title: string; meta: string; data: string }[] = [
  { stems: ["vocals", "drums", "bass"], title: "Night drive", meta: "Your upload · 8 stems", data: "A min · 92 bpm · 3:48" },
  { stems: ["guitar", "vocals", "piano"], title: "Paper Moons", meta: "Ivy Lane · 5 stems", data: "D maj · 104 bpm · 4:12" },
  { stems: ["piano", "strings", "other"], title: "Low Tide", meta: "Mara Vey · 2 stems", data: "F maj · 76 bpm · 3:05" },
  { stems: ["synth", "bass", "drums"], title: "Glass City", meta: "Your upload · 6 stems", data: "E min · 118 bpm · 3:31" },
];

const order: Phase[] = ["idle", "tray", "pasted", "importing", "ready", "picker"];
const atLeast = (s: S, p: Phase) => order.indexOf(s.phase) >= order.indexOf(p);

async function script(a: Act<S>) {
  const compact = a.layout === "compact";
  await a.wait(600);
  a.mark("open");
  await a.click({ at: "paste-btn", x: 0.8, y: 0.6 });
  await a.set({ phase: "tray" });
  await a.wait(500);

  a.mark("paste");
  if (compact) {
    await a.click({ at: "paste-link", x: 0.75, y: 0.6 });
    await a.set({ phase: "pasted" });
  } else {
    // ⌘V, shown as keycaps just under the field it pastes into.
    await a.set({ hud: true });
    await a.wait(260);
    await a.set({ phase: "pasted" });
    await a.wait(420);
    await a.set({ hud: false });
  }
  await a.wait(compact ? 550 : 200);

  a.mark("import");
  await a.click({ at: "import", x: 0.72, y: 0.6 });
  await a.set({ phase: "importing" });
  void a.move(compact ? { x: 300, y: 200 } : { x: 560, y: 220 });
  await a.wait(1300);

  a.mark("ready");
  await a.set({ phase: "ready" });
  // The match holds; the cursor sets off toward Choose stems as it settles.
  await a.wait(250);

  a.mark("choose");
  await a.click({ at: "choose", x: 0.6, y: 0.6 });
  await a.set({ phase: "picker" });
  await a.wait(450);
  // Rest on Separate, the next step, in its hover state.
  await a.move({ at: "separate", x: 0.84, y: 0.78 });
}

export default function Scene({ mode }: { mode: DemoMode }) {
  const touch = useTouch();
  return (
    <Stage<S>
      width={800}
      height={420}
      compact={{ below: 600, width: 358, height: 384 }}
      theme="dark"
      palette="mono"
      play="once"
      initial={initial}
      poster={mode === "poster" ? POSTER : undefined}
      script={mode === "play" ? script : undefined}
      cursor={{
        at: { wide: { x: 470, y: 230 }, compact: { x: 300, y: 330 } },
        style: touch ? "touch" : "real",
        ripple: touch,
        idle: false,
      }}
      className="tb-stage lk"
    >
      {(s, _rect, layout) => {
        const compact = layout === "compact";
        const trayOpen = s.phase === "tray" || s.phase === "pasted";
        const row = atLeast(s, "importing");
        const ready = atLeast(s, "ready");
        const cards = compact ? LIBRARY.slice(0, 2) : LIBRARY.slice(0, 3);
        const picker = s.phase === "picker";
        // The tray: on a desktop it opens from the button and closes toward the
        // new row; on a phone it opens in the flow and pushes the songs down.
        const tray = (
          <div className="lk-tray" data-open={trayOpen || undefined} data-sent={row || undefined}>
            <div className="lk-tray-label">Spotify song link</div>
            <div className="lk-field" data-filled={s.phase !== "tray" || undefined}>
              <States
                align="start"
                value={s.phase === "tray" ? "empty" : "filled"}
                states={{
                  empty: <span className="lk-placeholder">open.spotify.com/track/…</span>,
                  filled: <span className="lk-link">{LINK}</span>,
                }}
              />
              {compact && (
                <span className="lk-pastebtn" data-target="paste-link" data-cursor="pointer">
                  <ClipboardPaste size={14} strokeWidth={2.25} />
                  Paste link
                </span>
              )}
            </div>
            <div className="lk-tray-foot">
              <States
                align="start"
                value={s.hud ? "keys" : "note"}
                states={{
                  note: <span>One song at a time</span>,
                  keys: <Kbd keys={["⌘", "V"]} className="lk-keys" />,
                }}
              />
              <Button size="medium" variant="primary" data-target="import" data-cursor="pointer" className="lk-import">
                Import
              </Button>
            </div>
          </div>
        );
        return (
          <Frame compact={compact}>
            <div className="lk-head">
              <div className="lk-title">
                Library{" "}
                <span className="lk-count" data-next={ready || undefined}>
                  <span className="lk-count-cell tb-mono" aria-hidden="true">
                    <span>24</span>
                    <span>25</span>
                  </span>{" "}
                  songs
                </span>
              </div>
              <div className="lk-actions">
                <Button
                  size="large"
                  icon={<Link2 size={14} strokeWidth={2.25} />}
                  data-target="paste-btn"
                  data-cursor="pointer"
                  data-open={trayOpen || undefined}
                  className="lk-paste"
                >
                  Paste a Spotify link
                </Button>
                <Button size="large" icon={<Plus size={14} strokeWidth={2.25} />} className="lk-add">
                  {compact ? "Add" : "Add song"}
                </Button>
              </div>

              {!compact && tray}
            </div>

            {compact && (
              <Collapse open={trayOpen} className="lk-tray-fold">
                {tray}
              </Collapse>
            )}
            <Collapse open={row} reveal="drop" className="lk-collapse">
              <div className="lk-rowcard" data-phase={s.phase}>
                <div className="lk-row">
                  <div className="lk-cover" data-ready={ready || undefined}>
                    <span className="lk-cover-skel" />
                    <span className="lk-cover-art">
                      <MonoCover width={compact ? 34 : 40} height={compact ? 26 : 30} />
                    </span>
                  </div>
                  <div className="lk-row-text">
                    <States
                      align="start"
                      value={ready ? "ready" : "importing"}
                      states={{
                        importing: (
                          <div className="lk-lines">
                            <div className="lk-row-title">Finding a match…</div>
                            <div className="lk-skel-lines">
                              <Bar w={compact ? 110 : 150} h={7} r={4} tone={3} />
                              <Bar w={compact ? 70 : 96} h={7} r={4} tone={2} />
                            </div>
                          </div>
                        ),
                        ready: (
                          <div className="lk-lines">
                            <div className="lk-row-title">
                              Slow Season <span>Harbor Lights</span>
                            </div>
                            <div className="lk-row-meta">
                              <span className="lk-matched">
                                Matched on Spotify <ExternalLink size={11} strokeWidth={2.25} />
                              </span>
                              <span className="lk-sep">·</span>
                              <span className="lk-ready">
                                <Check size={12} strokeWidth={2.5} /> Ready to split
                              </span>
                            </div>
                          </div>
                        ),
                      }}
                    />
                  </div>
                  {!compact && (
                    <Button
                      size="large"
                      variant="primary"
                      icon={<Split size={14} strokeWidth={2.25} />}
                      trailingIcon={<span className="lk-chev" aria-hidden="true" />}
                      className="lk-choose"
                      data-ready={ready || undefined}
                      data-expanded={picker || undefined}
                      aria-expanded={picker}
                      data-target="choose"
                      data-cursor="pointer"
                    >
                      Choose stems
                    </Button>
                  )}
                </div>
                {compact && (
                  <div className="lk-choose-row" data-ready={ready || undefined}>
                    <span className="lk-choose-skel" />
                    <Button
                      size="large"
                      variant="primary"
                      icon={<Split size={14} strokeWidth={2.25} />}
                      trailingIcon={<span className="lk-chev" aria-hidden="true" />}
                      className="lk-choose"
                      data-ready={ready || undefined}
                      data-expanded={picker || undefined}
                      aria-expanded={picker}
                      data-target="choose"
                      data-cursor="pointer"
                    >
                      Choose stems
                    </Button>
                  </div>
                )}

                {/* The stem picker unfolds from the row. */}
                <Collapse open={s.phase === "picker"} reveal="drop" className="lk-picker-fold">
                  <div className="lk-picker">
                    <div className="lk-picker-ask">Stems selected</div>
                    <div className="lk-picks">
                      {[PICKS].map((row, r) => (
                        <div key={r} className="lk-pick-row">
                          {row.map((stem) => (
                            <span key={stem} className="lk-pick" style={hue(stem)}>
                              <i />
                              {STEM_NAME[stem]}
                              {!compact && <Check size={12} strokeWidth={2.5} />}
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                    <div className="lk-picker-foot">
                      <span>
                        <b className="tb-mono">4</b> selected · Counts as <b className="tb-mono">1</b> song
                      </span>
                      <Button size="medium" variant="primary" className="lk-separate" data-target="separate" data-cursor="pointer">
                        Separate
                      </Button>
                    </div>
                  </div>
                </Collapse>
              </div>
            </Collapse>

            {/* Whole song cards; at match time they fold into one muted strip. */}
            <Collapse open={!ready} className="lk-lib">
              <div className="lk-grid">
                {cards.map((card, i) => (
                  <div key={card.title} className="lk-card">
                    <div className="lk-card-cover">
                      {(compact ? card.stems.slice(0, 1) : card.stems).map((stem, k) => (
                        <Wave
                          key={stem}
                          stem={stem}
                          width={compact ? 114 : 130}
                          height={k === 0 ? (compact ? 14 : 18) : 5}
                          step={3.5}
                          strokeWidth={1.6}
                          seed={40 + i * 7 + k}
                        />
                      ))}
                    </div>
                    <div className="lk-card-text">
                      <div className="lk-card-title">{card.title}</div>
                      <div className="lk-card-meta">{card.meta}</div>
      
                    </div>
                  </div>
                ))}
              </div>
            </Collapse>
            {/* On a phone the picker takes the strip's room once it opens. */}
            <Collapse open={ready && !(compact && picker)} className="lk-recent-fold">
              <div className="lk-recent">
                <span className="lk-recent-label">Recent songs</span>
                <span className="lk-recent-titles">
                  {(compact ? LIBRARY.slice(0, 2) : LIBRARY).map((c) => (
                    <span key={c.title}>{c.title}</span>
                  ))}
                </span>
              </div>
            </Collapse>
          </Frame>
        );
      }}
    </Stage>
  );
}

/** Wide: the web app in a browser window, cropped close. Compact: the app panel every demo shares. */
function Frame({ compact, children }: { compact: boolean; children: React.ReactNode }) {
  if (compact)
    return (
      <div className="tb-panel lk-win">
        <div className="lk-body">{children}</div>
      </div>
    );
  return (
    <Window url="studio.timbrel.samz.in" urlShape="pill" className="lk-win tb-win" body={{ className: "lk-body" }}>
      {children}
    </Window>
  );
}
