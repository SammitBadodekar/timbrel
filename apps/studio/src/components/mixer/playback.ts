/**
 * Play/pause with a count-in measured in bars of the song's own meter. The
 * store's togglePlay owns plain play/pause and cancelling a count-in; we only
 * take over starting a count-in so its length follows the beat map.
 */
import { useStudioStore } from "../../store/studioStore";
import { usePractice } from "./view";
import { beatMap } from "./music";

export async function togglePlayback() {
  const s = useStudioStore.getState(),
    engine = s.engine,
    bars = usePractice.getState().countInBars;
  if (!engine || s.loading) return;
  if (s.countingIn || engine.isPlaying || bars <= 0) return s.togglePlay();
  const analysis = s.detail?.analysis ?? null,
    map = beatMap(analysis, s.project.beatGridOffsetSec);
  const interval = 60 / ((analysis?.bpm || 120) * engine.tempoRatio);
  useStudioStore.setState({ countingIn: true });
  engine.startCountIn(bars * map.beatsPerBar, interval, () => {
    engine
      .play()
      .then(() => {
        if (useStudioStore.getState().engine === engine)
          useStudioStore.setState({ playing: true, countingIn: false });
      })
      .catch((e: Error) =>
        useStudioStore.setState({ error: e.message, countingIn: false }),
      );
  });
}

export function setCountInBars(n: number) {
  const bars = Math.max(0, Math.min(2, n));
  usePractice.getState().setCountInBars(bars);
  const s = useStudioStore.getState();
  if (s.countIn !== bars > 0) s.toggleCountIn();
}

/** Back to the loop start when inside an active loop, else the song start. */
export function backToStart() {
  const s = useStudioStore.getState(),
    loop = s.project.loops[0],
    t = s.engine?.currentTime || 0;
  s.seek(loop?.enabled && t > loop.startSec + 0.25 ? loop.startSec : 0);
}
