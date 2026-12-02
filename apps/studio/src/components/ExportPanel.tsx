/** Shared Radix primitives own the data-state enter/exit animations. */
import { useState } from "react";
import { downloadZip } from "client-zip";
import { Download, Layers3, LoaderCircle } from "lucide-react";
import { STEM_LABELS, type StemKind } from "@core/stems";
import {
  EXPORT_MODES,
  MODE_LABEL,
  exportFileName,
  safeFilename,
  type ExportMode,
} from "@core/export";
import { MOCK } from "../lib/api";
import { useStudioStore } from "../store/studioStore";
import { downloadBlob, encodeWav } from "../lib/wav";
import { hue } from "./picker/hue";
import { laneRank } from "./mixer/music";
import { track } from "../lib/analytics";
import "../assets/screens/mixer.css";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
export default function ExportPanel() {
  const open = useStudioStore((s) => s.exportOpen),
    stemKinds = useStudioStore((s) => s.stemKinds),
    title = useStudioStore((s) => s.detail?.song.title) || "Timbrel";
  const [mode, setMode] = useState<ExportMode>("mixdown"),
    [selected, setSelected] = useState<StemKind[] | null>(null),
    [remove, setRemove] = useState<StemKind | "">(""),
    [bake, setBake] = useState(true),
    [click, setClick] = useState(false),
    [depth, setDepth] = useState<16 | 24>(24),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [done, setDone] = useState("");
  const kinds = [...stemKinds].sort((a, b) => laneRank(a) - laneRank(b));
  const chosen = selected || kinds;
  async function run(task: () => Promise<void>, label: string) {
    setBusy(label);
    setError("");
    setDone("");
    const props = {
      type: task === originals ? "original_stems" : "wav",
      mode: task === originals ? null : mode,
      stem_count: task === originals ? kinds.length : chosen.length,
      bake_tempo_key: task === originals ? null : bake,
      bit_depth: task === originals ? null : depth,
    };
    const started = performance.now();
    track("export_started", props);
    try {
      await task();
      track("export_completed", { ...props, seconds: Math.round((performance.now() - started) / 100) / 10 });
      setDone("Your export is ready. Enjoy your practice.");
    } catch (e) {
      track("export_failed", { ...props, message: (e as Error).message.slice(0, 120) });
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function originals() {
    const state = useStudioStore.getState(),
      files = state.detail?.files;
    if (!files) throw new Error("Stems are unavailable.");
    async function* inputs() {
      for (const kind of kinds) {
        const file = files!.stems[kind];
        if (!file) continue;
        const response = await fetch(file.flac);
        if (!response.ok)
          throw new Error(
            `Could not download ${STEM_LABELS[kind]}. Reopen the song to refresh its links.`,
          );
        yield {
          name: `${safeFilename(STEM_LABELS[kind])}.${MOCK ? "wav" : "flac"}`,
          input: response.body!,
          lastModified: new Date(state.detail!.song.createdAt),
        };
      }
    }
    downloadBlob(
      await downloadZip(inputs()).blob(),
      `${safeFilename(title)} - original stems.zip`,
    );
  }
  async function render() {
    const state = useStudioStore.getState(),
      engine = state.engine;
    if (!engine) throw new Error("Wait for the stems to finish loading.");
    const anySolo = kinds.some((k) => state.project.mixer[k]?.soloed);
    const gain = (kind: StemKind) => {
      const m = state.project.mixer[kind];
      return m && !m.muted && (!anySolo || m.soloed) ? m.gain : 0;
    };
    const renderKinds =
      mode === "click"
        ? []
        : mode === "minus-one"
          ? kinds.filter((k) => k !== (remove || kinds[0]))
          : chosen;
    if (mode !== "click" && !renderKinds.length)
      throw new Error("Choose at least one stem.");
    if (mode === "stems") {
      const files = [];
      for (const kind of renderKinds) {
        const buffer = await engine.renderExport({
          stems: [{ kind, gain: state.project.mixer[kind]?.gain ?? 1 }],
          bakeTempoKey: bake,
        });
        files.push({
          name: exportFileName(title, STEM_LABELS[kind], "wav"),
          input: encodeWav(buffer, depth),
        });
      }
      downloadBlob(
        await downloadZip(files).blob(),
        `${safeFilename(title)} - WAV stems.zip`,
      );
    } else {
      const buffer = await engine.renderExport({
        stems: renderKinds.map((kind) => ({ kind, gain: gain(kind) })),
        click: mode === "click" || click,
        bakeTempoKey: bake,
      });
      downloadBlob(
        encodeWav(buffer, depth),
        exportFileName(title, MODE_LABEL[mode], "wav"),
      );
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && !busy) useStudioStore.getState().closeExport();
      }}
    >
      <DialogContent
        className="export-dialog mx-export"
        onInteractOutside={(e) => {
          if (busy) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <DialogHeader className="mx-export-head">
          <DialogTitle>Export stems</DialogTitle>
          <DialogDescription>
            Render your mix as WAV, or download the original{" "}
            {MOCK ? "demo WAV" : "FLAC"} stems.
          </DialogDescription>
        </DialogHeader>
        <div className="mx-export-modes" role="group" aria-label="What to export">
          {EXPORT_MODES.map((m) => (
            <button
              className="mx-export-mode"
              key={m}
              aria-pressed={mode === m}
              disabled={!!busy}
              onClick={() => setMode(m)}
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
        {(mode === "stems" || mode === "mixdown") && (
          <fieldset className="mx-export-stems">
            <legend>
              {mode === "stems"
                ? "Instruments to export"
                : "Instruments in your mix"}
            </legend>
            {kinds.map((k) => (
              <label key={k} style={{ "--hue": hue(k) } as React.CSSProperties}>
                <input
                  type="checkbox"
                  disabled={!!busy}
                  checked={chosen.includes(k)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...chosen, k]
                        : chosen.filter((s) => s !== k),
                    )
                  }
                />
                <span className="mx-export-dot" aria-hidden="true" />
                {STEM_LABELS[k]}
              </label>
            ))}
          </fieldset>
        )}
        {mode === "minus-one" && (
          <label className="mx-export-field">
            Remove instrument
            <select
              value={remove || kinds[0]}
              onChange={(e) => setRemove(e.target.value as StemKind)}
              disabled={!!busy}
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {STEM_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="mx-export-settings">
          <label className="mx-export-field is-inline">
            WAV quality
            <select
              value={depth}
              onChange={(e) => setDepth(Number(e.target.value) as 16 | 24)}
              disabled={!!busy}
            >
              <option value={24}>24-bit</option>
              <option value={16}>16-bit</option>
            </select>
          </label>
          <label className="mx-export-check">
            <input
              type="checkbox"
              checked={bake}
              disabled={!!busy}
              onChange={(e) => setBake(e.target.checked)}
            />
            Apply speed & pitch
          </label>
          {mode === "mixdown" && (
            <label className="mx-export-check">
              <input
                type="checkbox"
                checked={click}
                disabled={!!busy}
                onChange={(e) => setClick(e.target.checked)}
              />
              Include metronome
            </label>
          )}
        </div>
        <p className="mx-export-note">
          Mixdown follows your faders, pan, mute and solo. Separate stems use
          each selected fader. Exports cover the whole song.
        </p>
        <div className="mx-export-actions">
          <button
            className="mx-btn"
            disabled={!!busy}
            onClick={() => void run(originals, "Packing stems…")}
          >
            {busy === "Packing stems…" ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Layers3 size={16} />
            )}
            {busy === "Packing stems…" ? busy : "Download original stem pack"}
          </button>
          <button
            className="mx-btn is-primary"
            disabled={!!busy}
            onClick={() => void run(render, "Rendering WAV…")}
          >
            {busy === "Rendering WAV…" ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <Download size={16} />
            )}
            {busy === "Rendering WAV…" ? busy : "Export WAV"}
          </button>
        </div>
        <p className="mx-export-status" role="status" aria-live="polite">
          {error ? <span role="alert">{error}</span> : done}
        </p>
      </DialogContent>
    </Dialog>
  );
}
