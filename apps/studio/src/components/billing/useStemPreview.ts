import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { StemKind } from "@core/stems";
import { songQuery } from "../../lib/queries";
import { byMixerOrder } from "../covers/generate";

/**
 * Small stem player for the paywall's "your song" panel: every stem plays in
 * sync from plain <audio> elements; solo mutes the others. Stops (and lets
 * go of the elements) when the panel closes.
 */
export function useStemPreview(songId: string | null, active: boolean) {
  const { data } = useQuery({
    ...songQuery(songId ?? "none"),
    enabled: !!songId && active,
    staleTime: 60_000,
  });
  const files = data?.files?.stems;
  const stems = (Object.keys(files ?? {}) as StemKind[]).sort(byMixerOrder);
  const duration = data?.result?.durationSec ?? data?.song.durationSec ?? 0;
  const audios = useRef(new Map<string, HTMLAudioElement>());
  const raf = useRef(0);
  const [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [solo, setSoloState] = useState<StemKind | null>(null);
  const soloRef = useRef<StemKind | null>(null);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    audios.current.forEach((a) => a.pause());
    setPlaying(false);
  }, []);

  useEffect(() => {
    if (active) return;
    stop();
    audios.current.forEach((a) => a.removeAttribute("src"));
    audios.current.clear();
    setTime(0);
  }, [active, stop]);
  useEffect(() => () => stop(), [stop]);

  const ensure = () => {
    if (!files) return [];
    for (const kind of stems) {
      if (audios.current.has(kind)) continue;
      const url = files[kind]?.stream;
      if (!url) continue;
      const a = new Audio(url);
      a.preload = "auto";
      a.muted = !!soloRef.current && soloRef.current !== kind;
      audios.current.set(kind, a);
    }
    return [...audios.current.values()];
  };

  const tick = () => {
    const els = [...audios.current.values()];
    const master = els[0];
    if (!master) return;
    const t = master.currentTime;
    // Keep followers within ~80 ms of the first stem.
    for (const a of els.slice(1))
      if (Math.abs(a.currentTime - t) > 0.08) a.currentTime = t;
    setTime(t);
    if (master.ended) {
      stop();
      setTime(0);
      els.forEach((a) => (a.currentTime = 0));
      return;
    }
    raf.current = requestAnimationFrame(tick);
  };

  const play = async () => {
    const els = ensure();
    if (!els.length) return;
    els.forEach((a) => (a.currentTime = time));
    try {
      await Promise.all(els.map((a) => a.play()));
      setPlaying(true);
      raf.current = requestAnimationFrame(tick);
    } catch {
      stop();
    }
  };

  const setSolo = (kind: StemKind | null) => {
    soloRef.current = kind;
    setSoloState(kind);
    audios.current.forEach((a, k) => (a.muted = !!kind && kind !== k));
  };

  return {
    ready: !!files && stems.length > 0,
    stems,
    duration,
    time,
    playing,
    solo,
    setSolo,
    toggle: () => (playing ? stop() : void play()),
  };
}
