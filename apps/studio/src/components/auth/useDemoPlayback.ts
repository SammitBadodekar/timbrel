import { useCallback, useEffect, useRef, useState } from "react";
import { DEMO_DURATION_SEC, type DemoStem } from "./prismGeometry";

export type DemoSource = "mix" | DemoStem;

/**
 * One clock for the sign-in demo. There is no demo audio asset in the studio
 * bundle, so the clock is a wall-clock timer; every visual (pill rail, lane
 * playhead, header time) reads the same fraction from `onFrame`, written to the
 * DOM directly (never setState per frame). Switching sources keeps the
 * position, like soloing a lane in the mixer.
 */
export function useDemoPlayback(onFrame: (fraction: number, seconds: number) => void) {
  const [source, setSource] = useState<DemoSource | null>(null);
  const [playing, setPlaying] = useState(false);
  const offset = useRef(0);
  const startedAt = useRef(0);
  const frame = useRef(onFrame);
  frame.current = onFrame;

  const position = useCallback(
    () =>
      playing
        ? offset.current + (performance.now() - startedAt.current) / 1000
        : offset.current,
    [playing],
  );

  useEffect(() => {
    if (!playing) {
      frame.current(offset.current / DEMO_DURATION_SEC, offset.current);
      return;
    }
    let raf = 0;
    const tick = () => {
      const sec = Math.min(DEMO_DURATION_SEC, position());
      frame.current(sec / DEMO_DURATION_SEC, sec);
      if (sec >= DEMO_DURATION_SEC) {
        offset.current = 0;
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, position]);

  const toggle = useCallback(
    (next: DemoSource) => {
      if (source === next && playing) {
        offset.current = position();
        setPlaying(false);
        return;
      }
      offset.current = position();
      startedAt.current = performance.now();
      setSource(next);
      setPlaying(true);
    },
    [source, playing, position],
  );

  /** Header play/pause: plays whatever is selected (the full mix by default). */
  const playPause = useCallback(() => {
    offset.current = position();
    if (playing) {
      setPlaying(false);
      return;
    }
    startedAt.current = performance.now();
    setSource((s) => s ?? "mix");
    setPlaying(true);
  }, [playing, position]);

  /**
   * Pill press: solo that stem (and start playing). Pressing the soloed pill
   * again returns to the full mix without stopping playback.
   */
  const solo = useCallback(
    (stem: DemoStem) => {
      offset.current = position();
      startedAt.current = performance.now();
      if (source === stem) {
        setSource("mix");
        return;
      }
      setSource(stem);
      setPlaying(true);
    },
    [source, position],
  );

  // Pause when the tab is hidden so the demo never "plays" unheard.
  useEffect(() => {
    if (!playing) return;
    const stop = () => {
      if (document.visibilityState !== "hidden") return;
      offset.current = position();
      setPlaying(false);
    };
    document.addEventListener("visibilitychange", stop);
    return () => document.removeEventListener("visibilitychange", stop);
  }, [playing, position]);

  return { source, playing, toggle, playPause, solo };
}

export const DEMO_LABEL: Record<DemoSource, string> = {
  mix: "Original mix",
  vocals: "Vocals",
  guitar: "Guitar",
  piano: "Piano",
  drums: "Drums",
  synth: "Synth",
  bass: "Bass",
};

/** Accessible name for a demo control: "Play vocals stem", "Pause the original mix". */
export const demoActionLabel = (source: DemoSource, live: boolean) =>
  `${live ? "Pause" : "Play"} ${source === "mix" ? "the original mix" : `${DEMO_LABEL[source].toLowerCase()} stem`}`;

export const formatDemoTime = (sec: number) => {
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
