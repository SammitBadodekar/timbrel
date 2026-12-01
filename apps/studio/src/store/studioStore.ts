/** Desktop store adapted to HTTP + signed media. The shared animation loop reads
 * the engine clock directly; no 60fps values are pushed through Zustand/React. */
import { create } from "zustand";
import type { LoopRegion } from "@core/project";
import type { Lyrics } from "@core/lyrics";
import type { PeaksFile } from "@core/peaks";
import type { StemKind } from "@core/stems";
import type { SongDetail, ProjectState, StemMix } from "../lib/api-types";
import { api } from "../lib/api";
import { StudioEngine } from "../audio/StudioEngine";
let loadSeq = 0;
let loadController: AbortController | null = null;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let pendingSave: { id: string; project: ProjectState } | null = null;
const defaults = (): ProjectState => ({
  mixer: {},
  tempoKey: { tempoRatio: 1, semitones: 0 },
  loops: [],
  beatGridOffsetSec: 0,
});
const defaultMix: StemMix = { gain: 1, muted: false, soloed: false, pan: 0 };
async function flushSave() {
  clearTimeout(saveTimer);
  const pending = pendingSave;
  pendingSave = null;
  if (!pending) return;
  try {
    await api.patchProject(pending.id, pending.project);
    if (useStudioStore.getState().songId === pending.id)
      useStudioStore.setState({ saveError: null, saving: false });
  } catch (e) {
    if (useStudioStore.getState().songId === pending.id)
      useStudioStore.setState({
        saveError: (e as Error).message,
        saving: false,
      });
  }
}
interface State {
  engine: StudioEngine | null;
  songId: string | null;
  detail: SongDetail | null;
  loading: boolean;
  error: string | null;
  saveError: string | null;
  saving: boolean;
  project: ProjectState;
  stemKinds: StemKind[];
  peaks: PeaksFile["stems"];
  duration: number;
  playing: boolean;
  countingIn: boolean;
  metronome: boolean;
  countIn: boolean;
  lyrics: Lyrics | null;
  lyricsLoading: boolean;
  exportOpen: boolean;
  load: (detail: SongDetail) => Promise<void>;
  dispose: () => void;
  persist: () => void;
  togglePlay: () => Promise<void>;
  seek: (seconds: number) => void;
  tick: () => void;
  setMix: (kind: StemKind, patch: Partial<StemMix>) => void;
  setTempo: (ratio: number) => void;
  setSemitones: (value: number) => void;
  setLoop: (loop: LoopRegion | null) => void;
  toggleLoop: () => void;
  toggleMetronome: () => void;
  toggleCountIn: () => void;
  nudge: (delta: number) => void;
  openExport: () => void;
  closeExport: () => void;
}
export const useStudioStore = create<State>((set, get) => ({
  engine: null,
  songId: null,
  detail: null,
  loading: true,
  error: null,
  saveError: null,
  saving: false,
  project: defaults(),
  stemKinds: [],
  peaks: {},
  duration: 0,
  playing: false,
  countingIn: false,
  metronome: false,
  countIn: false,
  lyrics: null,
  lyricsLoading: false,
  exportOpen: false,
  async load(detail) {
    get().dispose();
    const seq = ++loadSeq,
      engine = new StudioEngine(),
      controller = new AbortController();
    loadController = controller;
    const stale = () => seq !== loadSeq;
    set({
      engine,
      songId: detail.song.id,
      detail,
      loading: true,
      error: null,
      saveError: null,
      project: structuredClone(detail.project),
      stemKinds: detail.song.stems,
      duration: detail.song.durationSec || 0,
      peaks: {},
      lyrics: null,
      lyricsLoading: true,
    });
    try {
      if (!detail.files) throw new Error("These stems are not ready yet.");
      const peaksPromise = fetch(detail.files.peaks, {
        signal: controller.signal,
      })
        .then(async (response) => {
          if (!response.ok) throw new Error("Waveforms unavailable");
          const peaks = (await response.json()) as PeaksFile;
          if (!stale()) set({ peaks: peaks.stems });
        })
        .catch(() => {});
      void api
        .lyrics(detail.song.id)
        .then((lyrics) => {
          if (!stale()) set({ lyrics, lyricsLoading: false });
        })
        .catch(() => {
          if (!stale()) set({ lyricsLoading: false });
        });
      const preferStream = !!document
        .createElement("audio")
        .canPlayType('audio/webm; codecs="opus"');
      const bytes: Partial<Record<StemKind, ArrayBuffer>> = {};
      await Promise.all(
        Object.entries(detail.files.stems).map(async ([name, files]) => {
          if (!files) return;
          let res = await fetch(preferStream ? files.stream : files.flac, {
            signal: controller.signal,
          });
          if (!res.ok && preferStream)
            res = await fetch(files.flac, { signal: controller.signal });
          if (!res.ok)
            throw new Error(
              `Could not load ${name}. Reopen the song to refresh its download links.`,
            );
          bytes[name as StemKind] = await res.arrayBuffer();
        }),
      );
      if (stale()) {
        controller.abort();
        return engine.dispose();
      }
      const kinds = await engine.loadStems(bytes, detail.result?.mixGain ?? 1);
      if (stale()) return engine.dispose();
      engine.applyMixerState(detail.project.mixer);
      await engine.applyTempoKey(detail.project.tempoKey);
      engine.setBeats(
        detail.analysis?.beatTimes || [],
        detail.analysis?.downbeatTimes || [],
        detail.project.beatGridOffsetSec,
      );
      engine.setLoop(detail.project.loops.find((l) => l.enabled) || null);
      await peaksPromise;
      if (stale()) return engine.dispose();
      const mixer: ProjectState["mixer"] = {};
      kinds.forEach((k) => {
        mixer[k] = { ...engine.getControls(k) };
      });
      set({
        loading: false,
        stemKinds: kinds,
        duration: engine.duration,
        project: { ...detail.project, mixer },
        peaks: Object.keys(get().peaks).length
          ? get().peaks
          : engine.computeAllPeaks(2000),
      });
    } catch (e) {
      if (!stale()) {
        engine.dispose();
        set({ error: (e as Error).message, loading: false, engine: null });
      }
    }
  },
  dispose() {
    ++loadSeq;
    loadController?.abort();
    loadController = null;
    void flushSave();
    get().engine?.dispose();
    set({
      engine: null,
      songId: null,
      detail: null,
      project: defaults(),
      loading: true,
      duration: 0,
      peaks: {},
      stemKinds: [],
      error: null,
      saveError: null,
      saving: false,
      lyrics: null,
      playing: false,
      countingIn: false,
      exportOpen: false,
      metronome: false,
      countIn: false,
    });
  },
  persist() {
    const { songId, project } = get();
    if (!songId) return;
    pendingSave = { id: songId, project: structuredClone(project) };
    set({ saving: true });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void flushSave(), 800);
  },
  async togglePlay() {
    const { engine, loading, countingIn } = get();
    if (!engine || loading) return;
    try {
      if (countingIn) {
        engine.cancelCountIn();
        set({ countingIn: false });
        return;
      }
      if (engine.isPlaying) {
        engine.pause();
        set({ playing: false });
        return;
      }
      const play = async () => {
        await engine.play();
        if (get().engine === engine) set({ playing: true, countingIn: false });
      };
      if (get().countIn) {
        set({ countingIn: true });
        engine.startCountIn(
          4,
          60 / ((get().detail?.analysis?.bpm || 120) * engine.tempoRatio),
          () =>
            void play().catch((e) =>
              set({ error: (e as Error).message, countingIn: false }),
            ),
        );
      } else await play();
    } catch (e) {
      set({ error: (e as Error).message, countingIn: false });
    }
  },
  seek(t) {
    get().engine?.seek(t);
  },
  tick() {
    const e = get().engine;
    if (!e?.isPlaying) return;
    if (e.activeLoop && e.currentTime >= e.activeLoop.endSec)
      e.seek(e.activeLoop.startSec);
    else if (e.currentTime >= e.duration) {
      e.handleEnded();
      set({ playing: false });
    }
  },
  setMix(kind, patch) {
    const s = get(),
      mix = { ...defaultMix, ...s.project.mixer[kind], ...patch };
    const project = {
      ...s.project,
      mixer: { ...s.project.mixer, [kind]: mix },
    };
    s.engine?.applyMixerState(project.mixer);
    set({ project });
    get().persist();
  },
  setTempo(ratio) {
    const s = get(),
      tempoRatio = Math.min(1.5, Math.max(0.5, ratio));
    s.engine?.setTempo(tempoRatio);
    set({
      project: {
        ...s.project,
        tempoKey: { ...s.project.tempoKey, tempoRatio },
      },
    });
    void s.engine?.ready().catch((e) => set({ error: (e as Error).message }));
    get().persist();
  },
  setSemitones(value) {
    const s = get(),
      semitones = Math.round(Math.min(12, Math.max(-12, value)));
    s.engine?.setSemitones(semitones);
    set({
      project: { ...s.project, tempoKey: { ...s.project.tempoKey, semitones } },
    });
    void s.engine?.ready().catch((e) => set({ error: (e as Error).message }));
    get().persist();
  },
  setLoop(loop) {
    const s = get();
    s.engine?.setLoop(loop?.enabled ? loop : null);
    set({ project: { ...s.project, loops: loop ? [loop] : [] } });
    get().persist();
  },
  toggleLoop() {
    const s = get(),
      loop = s.project.loops[0] || {
        id: crypto.randomUUID(),
        startSec: 0,
        endSec: s.duration,
        enabled: false,
      };
    get().setLoop({ ...loop, enabled: !loop.enabled });
  },
  toggleMetronome() {
    const metronome = !get().metronome;
    get().engine?.setMetronome(metronome);
    set({ metronome });
  },
  toggleCountIn() {
    set({ countIn: !get().countIn });
  },
  nudge(delta) {
    const s = get(),
      beatGridOffsetSec = s.project.beatGridOffsetSec + delta;
    set({ project: { ...s.project, beatGridOffsetSec } });
    s.engine?.setBeats(
      s.detail?.analysis?.beatTimes || [],
      s.detail?.analysis?.downbeatTimes || [],
      beatGridOffsetSec,
    );
    get().persist();
  },
  openExport() {
    set({ exportOpen: true });
  },
  closeExport() {
    set({ exportOpen: false });
  },
}));
