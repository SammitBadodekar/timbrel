/**
 * "Export as Short": turns a section of the song into a 9:16 MP4 the user can
 * post. Two styles: the song coming apart stem by stem, or the mixer as it is
 * (a muted part becomes a play-along). Rendered in the browser; see lib/short.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Clapperboard, Copy, Download, LoaderCircle, Share2 } from "lucide-react";
import { useStudioStore } from "../store/studioStore";
import { artworkOf } from "./covers/SongCover";
import { downloadBlob } from "../lib/wav";
import { safeFilename } from "@core/export";
import { track } from "../lib/analytics";
import {
  SHORT_H,
  SHORT_W,
  drawShortFrame,
  encodeShort,
  ensureShortFonts,
  loadCover,
  planShort,
  shortCaption,
  shortSupported,
  type ShortPlan,
  type ShortSong,
  type ShortStyle,
} from "../lib/short";
import { formatClock } from "./mixer/music";
import "../assets/screens/mixer.css";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";

type Length = "loop" | 15 | 30 | 60;

export default function ShortPanel() {
  const open = useStudioStore((s) => s.shortOpen);
  return open ? <ShortDialog /> : null;
}

function ShortDialog() {
  const detail = useStudioStore((s) => s.detail),
    kinds = useStudioStore((s) => s.stemKinds),
    peaks = useStudioStore((s) => s.peaks),
    duration = useStudioStore((s) => s.duration),
    mixer = useStudioStore((s) => s.project.mixer),
    loop = useStudioStore((s) => s.project.loops[0]);
  const loopOn = !!loop?.enabled && loop.endSec - loop.startSec >= 5;
  const [style, setStyle] = useState<ShortStyle>("apart"),
    [length, setLength] = useState<Length>(loopOn ? "loop" : 30),
    [cover, setCover] = useState<ImageBitmap | null>(null),
    [busy, setBusy] = useState(false),
    [progress, setProgress] = useState(0),
    [error, setError] = useState(""),
    [result, setResult] = useState<{ blob: Blob; url: string } | null>(null),
    [copied, setCopied] = useState(false);
  // State, not a ref: the dialog mounts its content after the first effects.
  const [preview, setPreview] = useState<HTMLCanvasElement | null>(null),
    abort = useRef<AbortController | null>(null);
  const title = detail?.song.title || "Untitled",
    supported = shortSupported();

  // Where the clip starts: the loop, else the playhead (moved back to fit).
  const [startAt] = useState(() => {
    const engine = useStudioStore.getState().engine;
    return engine ? engine.currentTime : 0;
  });
  const section = useMemo(() => {
    if (length === "loop" && loop)
      return {
        start: loop.startSec,
        len: Math.min(60, loop.endSec - loop.startSec),
      };
    const len = Math.min(length === "loop" ? 30 : length, duration);
    return { start: Math.max(0, Math.min(startAt, duration - len)), len };
  }, [length, loop, duration, startAt]);

  useEffect(() => {
    let live = true;
    void loadCover(detail ? artworkOf(detail.song) : null).then((c) => live && setCover(c));
    return () => {
      live = false;
    };
  }, [detail]);

  const song: ShortSong = useMemo(
    () => ({
      title,
      artist: detail?.song.artist ?? null,
      durationSec: duration,
      peaks,
      cover,
    }),
    [title, detail, duration, peaks, cover],
  );
  const planned = useMemo((): { plan: ShortPlan | null; problem: string } => {
    try {
      return {
        plan: planShort({
          style,
          startSec: section.start,
          durationSec: section.len,
          kinds,
          song,
          mixer,
        }),
        problem: "",
      };
    } catch (e) {
      return { plan: null, problem: (e as Error).message };
    }
  }, [style, section, kinds, song, mixer]);

  // Poster preview: a frame from the second segment (a solo, or the mix).
  useEffect(() => {
    const canvas = preview,
      plan = planned.plan;
    if (!canvas || !plan) return;
    let live = true;
    void ensureShortFonts().then(() => {
      if (!live) return;
      const seg = plan.segments[1] ?? plan.segments[0]!;
      drawShortFrame(
        canvas.getContext("2d")!,
        plan,
        song,
        Math.min(plan.durationSec - 0.1, (seg.from + seg.to) / 2),
      );
    });
    return () => {
      live = false;
    };
  }, [planned, song, preview]);

  useEffect(
    () => () => {
      abort.current?.abort();
      if (result) URL.revokeObjectURL(result.url);
    },
    [result],
  );

  function close() {
    abort.current?.abort();
    useStudioStore.getState().closeShort();
  }

  async function make() {
    const engine = useStudioStore.getState().engine,
      plan = planned.plan;
    if (!engine || !plan) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true);
    setError("");
    setProgress(0);
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    const props = {
      style,
      seconds: Math.round(plan.durationSec),
      stem_count: plan.lanes.length,
      has_cover: !!cover,
    };
    const started = performance.now();
    track("short_export_started", props);
    try {
      const blob = await encodeShort({
        engine,
        plan,
        song,
        onProgress: setProgress,
        signal: controller.signal,
      });
      track("short_export_completed", {
        ...props,
        render_seconds: Math.round((performance.now() - started) / 100) / 10,
        megabytes: Math.round(blob.size / 1e5) / 10,
      });
      setResult({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      track("short_export_failed", { ...props, message: (e as Error).message.slice(0, 120) });
      setError((e as Error).message);
    } finally {
      if (abort.current === controller) abort.current = null;
      setBusy(false);
    }
  }

  const fileName = `${safeFilename(title)} - Timbrel short.mp4`;
  const caption = planned.plan ? shortCaption(title, planned.plan) : "";
  const canShare =
    !!result &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [new File([result.blob], fileName, { type: "video/mp4" })] });

  async function share() {
    if (!result) return;
    const file = new File([result.blob], fileName, { type: "video/mp4" });
    try {
      await navigator.share({ files: [file], text: caption });
      track("short_shared", { style });
    } catch {
      /* dismissed */
    }
  }

  const lengths: Length[] = [...(loopOn ? (["loop"] as const) : []), 15, 30, 60];

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && close()}>
      <DialogContent
        className="export-dialog mx-export mx-short"
        onInteractOutside={(e) => busy && e.preventDefault()}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
      >
        <DialogHeader className="mx-export-head">
          <DialogTitle>Export as Short</DialogTitle>
          <DialogDescription>
            A vertical video of your song for TikTok, Reels and Shorts. Made on
            your device, nothing is uploaded.
          </DialogDescription>
        </DialogHeader>
        <div className="mx-short-body">
          <div className="mx-short-preview">
            {result ? (
              <video src={result.url} controls playsInline autoPlay loop />
            ) : (
              <canvas ref={setPreview} width={SHORT_W} height={SHORT_H} aria-label="Preview" />
            )}
          </div>
          <div className="mx-short-options">
            <div className="mx-export-modes" role="group" aria-label="Style">
              <button
                className="mx-export-mode"
                aria-pressed={style === "apart"}
                disabled={busy}
                onClick={() => setStyle("apart")}
              >
                Stem by stem
              </button>
              <button
                className="mx-export-mode"
                aria-pressed={style === "mix"}
                disabled={busy}
                onClick={() => setStyle("mix")}
              >
                My mix
              </button>
            </div>
            <p className="mx-export-note">
              {style === "apart"
                ? "The full song, then each instrument on its own, then everything again."
                : "Exactly what your mixer plays. Mute your part to make a play-along."}
            </p>
            <div className="mx-export-modes" role="group" aria-label="Length">
              {lengths.map((l) => (
                <button
                  key={l}
                  className="mx-export-mode"
                  aria-pressed={length === l}
                  disabled={busy}
                  onClick={() => setLength(l)}
                >
                  {l === "loop" ? "Loop" : `${l} s`}
                </button>
              ))}
            </div>
            <p className="mx-export-note">
              {formatClock(section.start)} to {formatClock(section.start + section.len)}
              {length === "loop" ? ", your loop" : ", from the playhead"}.
            </p>
            {(planned.problem || error || !supported) && (
              <p className="mx-export-status">
                <span role="alert">
                  {!supported
                    ? "Your browser can't make videos. Try Chrome, Edge or Safari."
                    : planned.problem || error}
                </span>
              </p>
            )}
            {busy && (
              <div
                className="mx-short-progress"
                role="progressbar"
                aria-valuenow={Math.round(progress * 100)}
              >
                <span style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
            )}
            <div className="mx-export-actions">
              {busy ? (
                <button className="mx-btn" onClick={() => abort.current?.abort()}>
                  <LoaderCircle size={16} className="spin" />
                  Cancel
                </button>
              ) : result ? (
                <>
                  <button
                    className="mx-btn"
                    onClick={() => {
                      void navigator.clipboard?.writeText(caption).then(() => {
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      });
                    }}
                  >
                    <Copy size={16} />
                    {copied ? "Copied" : "Copy caption"}
                  </button>
                  {canShare && (
                    <button className="mx-btn" onClick={() => void share()}>
                      <Share2 size={16} />
                      Share
                    </button>
                  )}
                  <button
                    className="mx-btn is-primary"
                    onClick={() => {
                      downloadBlob(result.blob, fileName);
                      track("short_downloaded", { style });
                    }}
                  >
                    <Download size={16} />
                    Download MP4
                  </button>
                </>
              ) : null}
              {!busy && (
                <button
                  className={result ? "mx-btn" : "mx-btn is-primary"}
                  disabled={!planned.plan || !supported}
                  onClick={() => void make()}
                >
                  <Clapperboard size={16} />
                  {result ? "Make again" : "Make video"}
                </button>
              )}
            </div>
            {busy && (
              <p className="mx-export-note" aria-live="polite">
                Making your video… {Math.round(progress * 100)}%
              </p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
