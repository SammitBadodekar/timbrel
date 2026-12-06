/** Browser port of the desktop StudioEngine. Single master output; no IPC,
 * sink routing or concert-light graph. Audio clocks stay outside React. */
import { computePeaks } from "@core/peaks";
import { STEM_KINDS, type StemKind } from "@core/stems";
import type { LoopRegion } from "@core/project";
import type { StemContribution } from "@core/export";
import { SoundTouchNode } from "@soundtouchjs/audio-worklet";
import processorUrl from "@soundtouchjs/audio-worklet/processor?url";
export interface StemControls {
  gain: number;
  muted: boolean;
  soloed: boolean;
  pan: number;
}
export interface ExportRenderSpec {
  stems: StemContribution[];
  click?: boolean;
  bakeTempoKey: boolean;
}
/** A short synthesised click on any context/destination (live bus or offline). */
function synthClick(
  ctx: BaseAudioContext,
  dest: AudioNode,
  when: number,
  accent: boolean,
): OscillatorNode {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.frequency.value = accent ? 1600 : 1000;
  const peak = accent ? 0.7 : 0.4;
  env.gain.setValueAtTime(0.0001, when);
  env.gain.exponentialRampToValueAtTime(peak, when + 0.002);
  env.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
  osc.connect(env);
  env.connect(dest);
  osc.start(when);
  osc.stop(when + 0.06);
  return osc;
}

export class StudioEngine {
  private readonly ctx = new AudioContext();
  private readonly buffers = new Map<StemKind, AudioBuffer>();
  private readonly gains = new Map<StemKind, GainNode>();
  private readonly panners = new Map<StemKind, StereoPannerNode>();
  private readonly sources = new Map<StemKind, AudioBufferSourceNode>();
  private readonly controls = new Map<StemKind, StemControls>();
  private readonly master = this.ctx.createGain();
  private stretch: SoundTouchNode | null = null;
  private workletReady: Promise<void> | null = null;
  private rebuildChain: Promise<void> = Promise.resolve();
  private startedAtCtxTime = 0;
  private offsetSec = 0;
  private playing = false;
  private rate = 1;
  private semitones = 0;
  private loop: LoopRegion | null = null;
  private readonly clickBus = this.ctx.createGain();
  private metronomeOn = false;
  private beatTimes: number[] = [];
  private downbeatSet = new Set<number>();
  private gridOffset = 0;
  private schedulerId: number | null = null;
  private nextBeatIdx = 0;
  private countInTimer: number | null = null;
  private countInNodes: OscillatorNode[] = [];
  private disposed = false;
  private readonly LOOKAHEAD = 0.1;
  private readonly SCHED_INTERVAL = 25;
  private mixGain = 1;
  /**
   * The uploaded file, played while the stems are still being made. While
   * set, it is the only thing that plays; `swapToStems` hands over to the
   * stems at the same playhead. Tempo/key apply to it like to the stems.
   */
  private original: { buffer: AudioBuffer; gain: GainNode } | null = null;
  duration = 0;
  constructor() {
    this.master.connect(this.ctx.destination);
    this.clickBus.gain.value = 0.3;
    this.clickBus.connect(this.ctx.destination);
  }
  /** Decodes the original upload and plays it until `swapToStems`. */
  async loadOriginal(bytes: ArrayBuffer): Promise<void> {
    const buffer = await this.ctx.decodeAudioData(bytes);
    if (this.disposed) return;
    const gain = this.ctx.createGain();
    gain.connect(this.master);
    this.original = { buffer, gain };
    this.master.gain.value = 1;
    this.duration = Math.max(this.duration, buffer.duration);
  }
  get playingOriginal(): boolean {
    return !!this.original;
  }
  /** Waveform of the original upload (one channel mix), for its lane. */
  computeOriginalPeaks(buckets: number): number[] {
    const buffer = this.original?.buffer;
    if (!buffer) return [];
    return computePeaks(
      Array.from({ length: buffer.numberOfChannels }, (_, c) =>
        buffer.getChannelData(c),
      ),
      buckets,
    );
  }
  /**
   * Hands playback from the original over to the loaded stems, keeping the
   * playhead and play/pause state (the stems restart at the same song time).
   */
  swapToStems(): void {
    if (!this.original || !this.buffers.size) return;
    const at = this.currentTime;
    if (this.playing) this.stopSources();
    this.original.gain.disconnect();
    this.original = null;
    this.master.gain.value = this.mixGain;
    this.duration = Math.max(
      0,
      ...[...this.buffers.values()].map((buffer) => buffer.duration),
    );
    this.offsetSec = Math.min(at, this.duration);
    this.nextBeatIdx = 0;
    if (this.playing) this.startSources(this.offsetSec);
  }
  async loadStems(
    bytes: Partial<Record<StemKind, ArrayBuffer>>,
    mixGain = 1,
  ): Promise<StemKind[]> {
    this.mixGain = mixGain;
    // While the original plays it keeps unity gain; the swap applies mixGain.
    if (!this.original) this.master.gain.value = mixGain;
    await Promise.all(
      Object.entries(bytes).map(async ([name, data]) => {
        const kind = name as StemKind;
        const buffer = await this.ctx.decodeAudioData(data!);
        if (this.disposed) return;
        const gain = this.ctx.createGain(),
          pan = this.ctx.createStereoPanner();
        gain.connect(pan);
        pan.connect(this.master);
        this.buffers.set(kind, buffer);
        this.gains.set(kind, gain);
        this.panners.set(kind, pan);
        this.controls.set(kind, {
          gain: 1,
          muted: false,
          soloed: false,
          pan: 0,
        });
        this.duration = Math.max(this.duration, buffer.duration);
      }),
    );
    this.applyMix();
    return STEM_KINDS.filter((k) => this.buffers.has(k));
  }
  private applyMix(): void {
    const anySolo = [...this.controls.values()].some((c) => c.soloed);
    for (const [kind, gain] of this.gains) {
      const c = this.controls.get(kind)!;
      gain.gain.setTargetAtTime(
        !c.muted && (!anySolo || c.soloed) ? c.gain : 0,
        this.ctx.currentTime,
        0.015,
      );
      this.panners
        .get(kind)!
        .pan.setTargetAtTime(c.pan, this.ctx.currentTime, 0.015);
    }
  }
  getControls(kind: StemKind): StemControls {
    return (
      this.controls.get(kind) ?? {
        gain: 1,
        muted: false,
        soloed: false,
        pan: 0,
      }
    );
  }
  applyMixerState(mixer: Partial<Record<StemKind, StemControls>>): void {
    for (const kind of this.controls.keys()) {
      const c = mixer[kind];
      if (c) this.controls.set(kind, { ...c, pan: c.pan ?? 0 });
    }
    this.applyMix();
  }
  setPan(kind: StemKind, pan: number): void {
    const c = this.controls.get(kind);
    if (c) {
      c.pan = Math.min(1, Math.max(-1, pan));
      this.applyMix();
    }
  }
  computeAllPeaks(buckets: number): Partial<Record<StemKind, number[]>> {
    const out: Partial<Record<StemKind, number[]>> = {};
    for (const [kind, buffer] of this.buffers)
      out[kind] = computePeaks(
        Array.from({ length: buffer.numberOfChannels }, (_, c) =>
          buffer.getChannelData(c),
        ),
        buckets,
      );
    return out;
  }
  /**
   * Render one export file through an `OfflineAudioContext` that mirrors the
   * live graph (DECISIONS.md → Export): selected stems → per-stem gains →
   * master → (SoundTouch when baking a non-neutral tempo/key) → destination,
   * so the output is bit-identical to what the user heard. Tempo is baked the
   * same way it plays — native `playbackRate` on every source and the node, the
   * processor compensating the pitch — and key via `pitchSemitones`. When the
   * tempo/key is neutral (or not baked) the stretch node is skipped entirely.
   *
   * A click track is synthesised fresh at the (tempo-scaled) beat times and
   * bypasses the stretch node, exactly like the live metronome's own bus.
   */
  async renderExport(spec: ExportRenderSpec): Promise<AudioBuffer> {
    const sampleRate = this.ctx.sampleRate;
    const rate = spec.bakeTempoKey ? this.rate : 1;
    const semis = spec.bakeTempoKey ? this.semitones : 0;
    const stretch = rate !== 1 || semis !== 0;

    // Longest contributing source, in samples at the render sample rate.
    let maxSamples = 0;
    for (const { kind } of spec.stems) {
      const buffer = this.buffers.get(kind);
      if (buffer) maxSamples = Math.max(maxSamples, buffer.length);
    }
    if (spec.click)
      maxSamples = Math.max(maxSamples, Math.ceil(this.duration * sampleRate));
    if (maxSamples === 0) throw new Error("Nothing selected to export.");

    // Output is compressed by 1/rate; a short tail lets the stretch FIFO flush.
    const tail = stretch ? Math.ceil(sampleRate * 0.5) : 0;
    const outLength = Math.ceil(maxSamples / rate) + tail;
    const offline = new OfflineAudioContext(2, outLength, sampleRate);

    const master = offline.createGain();
    master.gain.value = this.mixGain;
    if (stretch) {
      await SoundTouchNode.register(offline, processorUrl);
      const node = new SoundTouchNode({ context: offline });
      node.playbackRate.value = rate;
      node.pitchSemitones.value = semis;
      master.connect(node);
      node.connect(offline.destination);
    } else {
      master.connect(offline.destination);
    }

    for (const { kind, gain } of spec.stems) {
      const buffer = this.buffers.get(kind);
      if (!buffer) continue;
      const source = offline.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      const g = offline.createGain();
      g.gain.value = gain;
      const pan = offline.createStereoPanner();
      pan.pan.value = this.controls.get(kind)?.pan ?? 0;
      source.connect(g);
      g.connect(pan);
      pan.connect(master);
      source.start(0);
    }

    if (spec.click) {
      const clickBus = offline.createGain();
      clickBus.gain.value = 0.9;
      clickBus.connect(offline.destination);
      for (let i = 0; i < this.beatTimes.length; i++) {
        const songTime = this.beatTimes[i] + this.gridOffset;
        if (songTime < 0) continue;
        synthClick(
          offline,
          clickBus,
          songTime / rate,
          this.downbeatSet.has(this.beatTimes[i]),
        );
      }
    }

    return offline.startRendering();
  }

  /**
   * Render one section of the stems for a Short: original tempo and key, each
   * stem's gain stepping at the given times (ramped over 60 ms so solos don't
   * click), with a short fade in and out. 48 kHz, which video encoders expect.
   */
  async renderSection(spec: {
    startSec: number;
    durationSec: number;
    stems: { kind: StemKind; steps: { at: number; gain: number }[] }[];
  }): Promise<AudioBuffer> {
    const sampleRate = 48_000,
      length = Math.ceil(spec.durationSec * sampleRate);
    const offline = new OfflineAudioContext(2, length, sampleRate);
    const master = offline.createGain();
    master.connect(offline.destination);
    const fadeIn = 0.15,
      fadeOut = Math.min(0.8, spec.durationSec / 4);
    master.gain.setValueAtTime(0, 0);
    master.gain.linearRampToValueAtTime(this.mixGain, fadeIn);
    master.gain.setValueAtTime(this.mixGain, spec.durationSec - fadeOut);
    master.gain.linearRampToValueAtTime(0, spec.durationSec);
    let any = false;
    for (const { kind, steps } of spec.stems) {
      const buffer = this.buffers.get(kind);
      if (!buffer || !steps.length) continue;
      any = true;
      const source = offline.createBufferSource();
      source.buffer = buffer;
      const g = offline.createGain();
      let prev = steps[0]!.gain;
      g.gain.setValueAtTime(prev, 0);
      for (const step of steps.slice(1)) {
        g.gain.setValueAtTime(prev, Math.max(0, step.at - 0.03));
        g.gain.linearRampToValueAtTime(step.gain, step.at + 0.03);
        prev = step.gain;
      }
      const pan = offline.createStereoPanner();
      pan.pan.value = this.controls.get(kind)?.pan ?? 0;
      source.connect(g);
      g.connect(pan);
      pan.connect(master);
      source.start(0, Math.max(0, spec.startSec), spec.durationSec);
    }
    if (!any) throw new Error("Nothing to render: the stems are not loaded.");
    return offline.startRendering();
  }

  get tempoRatio(): number {
    return this.rate;
  }
  get semitoneShift(): number {
    return this.semitones;
  }
  async applyTempoKey(state: {
    tempoRatio: number;
    semitones: number;
  }): Promise<void> {
    this.setTempo(state.tempoRatio);
    this.setSemitones(state.semitones);
    await this.rebuildChain;
  }
  setTempo(ratio: number): void {
    const next = Math.min(1.5, Math.max(0.5, ratio));
    if (next === this.rate) return;
    if (this.playing) {
      this.offsetSec = this.currentTime;
      this.startedAtCtxTime = this.ctx.currentTime;
    }
    this.rate = next;
    for (const source of this.sources.values())
      source.playbackRate.value = next;
    if (this.originalSource) this.originalSource.playbackRate.value = next;
    if (this.stretch) this.stretch.playbackRate.value = next;
    this.nextBeatIdx = 0;
    this.scheduleRebuild();
  }
  setSemitones(value: number): void {
    this.semitones = Math.round(Math.min(12, Math.max(-12, value)));
    if (this.stretch) this.stretch.pitchSemitones.value = this.semitones;
    this.scheduleRebuild();
  }
  private scheduleRebuild(): void {
    this.rebuildChain = this.rebuildChain
      .catch(() => {})
      .then(async () => {
        if (this.disposed) return;
        if (this.rate !== 1 || this.semitones !== 0) {
          this.workletReady ??= SoundTouchNode.register(this.ctx, processorUrl);
          await this.workletReady;
          if (this.disposed) return;
          this.stretch ??= new SoundTouchNode({ context: this.ctx });
          this.stretch.playbackRate.value = this.rate;
          this.stretch.pitchSemitones.value = this.semitones;
          this.master.disconnect();
          this.stretch.disconnect();
          this.master.connect(this.stretch);
          this.stretch.connect(this.ctx.destination);
        } else {
          this.master.disconnect();
          this.stretch?.disconnect();
          this.master.connect(this.ctx.destination);
        }
      });
  }
  async ready(): Promise<void> {
    await this.rebuildChain;
  }
  // --- Loop region ----------------------------------------------------------

  /** Set the active loop, or null to disable. Studio passes the enabled one. */
  setLoop(loop: LoopRegion | null): void {
    this.loop = loop && loop.endSec > loop.startSec ? loop : null;
  }

  get activeLoop(): LoopRegion | null {
    return this.loop;
  }

  // --- Metronome ------------------------------------------------------------

  /** Feed the click scheduler the detected beats + the manual grid nudge. */
  setBeats(
    beatTimes: number[],
    downbeatTimes: number[],
    gridOffset: number,
  ): void {
    this.beatTimes = beatTimes;
    this.downbeatSet = new Set(downbeatTimes);
    this.gridOffset = gridOffset;
  }

  get metronomeEnabled(): boolean {
    return this.metronomeOn;
  }

  setMetronome(on: boolean): void {
    this.metronomeOn = on;
    if (on && this.playing) this.startScheduler();
    else if (!on) this.stopScheduler();
  }

  private startScheduler(): void {
    if (this.schedulerId != null) return;
    this.nextBeatIdx = 0;
    this.schedulerId = window.setInterval(
      () => this.scheduleClicks(),
      this.SCHED_INTERVAL,
    );
  }

  private stopScheduler(): void {
    if (this.schedulerId == null) return;
    window.clearInterval(this.schedulerId);
    this.schedulerId = null;
  }

  /**
   * Lookahead scheduler: each tick, queue every beat whose wall-clock time falls
   * in the next `LOOKAHEAD` window. Beat song-time `t + gridOffset` maps to
   * wall-clock via the transport clock (`startedAtCtxTime`/`offsetSec`/`rate`),
   * so clicks track tempo and the nudge. `nextBeatIdx` (reset on any
   * seek/tempo change) prevents double-scheduling as the window advances.
   */
  private scheduleClicks(): void {
    if (!this.metronomeOn || !this.playing) return;
    const now = this.ctx.currentTime;
    const windowEnd = now + this.LOOKAHEAD;
    // Never click at/after the loop end — playback wraps there.
    const limit = this.loop ? this.loop.endSec : this.duration;
    while (this.nextBeatIdx < this.beatTimes.length) {
      const beat = this.beatTimes[this.nextBeatIdx];
      const songTime = beat + this.gridOffset;
      if (songTime >= limit) return;
      const at =
        this.startedAtCtxTime + (songTime - this.offsetSec) / this.rate;
      if (at > windowEnd) return; // beats are sorted — nothing else is in range
      this.nextBeatIdx++;
      if (at < now) continue; // already elapsed — skip, but don't revisit
      this.click(at, this.downbeatSet.has(beat));
    }
  }

  /** A short synthesised click on the live bus; downbeats ring higher + louder. */
  private click(when: number, accent: boolean): OscillatorNode {
    return synthClick(this.ctx, this.clickBus, when, accent);
  }

  get isCountingIn(): boolean {
    return this.countInTimer != null;
  }

  /**
   * Play `beats` count-in clicks spaced `interval` s apart, then invoke
   * `onComplete` (which starts the transport). Cancels any prior count-in.
   */
  startCountIn(beats: number, interval: number, onComplete: () => void): void {
    this.cancelCountIn();
    void this.ctx.resume();
    const first = this.ctx.currentTime + 0.12;
    for (let i = 0; i < beats; i++) {
      this.countInNodes.push(this.click(first + i * interval, i === 0));
    }
    const totalMs = (first - this.ctx.currentTime + beats * interval) * 1000;
    this.countInTimer = window.setTimeout(() => {
      this.countInTimer = null;
      this.countInNodes = [];
      onComplete();
    }, totalMs);
  }

  cancelCountIn(): void {
    if (this.countInTimer != null) {
      window.clearTimeout(this.countInTimer);
      this.countInTimer = null;
    }
    for (const osc of this.countInNodes) {
      try {
        osc.stop();
      } catch {
        // already stopped
      }
    }
    this.countInNodes = [];
  }

  setGain(kind: StemKind, value: number): void {
    const c = this.controls.get(kind);
    if (!c) return;
    c.gain = value;
    this.applyMix();
  }

  toggleMute(kind: StemKind): boolean {
    const c = this.controls.get(kind);
    if (!c) return false;
    c.muted = !c.muted;
    this.applyMix();
    return c.muted;
  }

  toggleSolo(kind: StemKind): boolean {
    const c = this.controls.get(kind);
    if (!c) return false;
    c.soloed = !c.soloed;
    this.applyMix();
    return c.soloed;
  }

  async play(): Promise<void> {
    if (this.playing) return;
    await this.ctx.resume();
    await this.rebuildChain;
    let from = this.offsetSec;
    if (from >= this.duration) from = 0;
    if (this.loop && (from < this.loop.startSec || from >= this.loop.endSec))
      from = this.loop.startSec;
    this.startSources(from);
    this.playing = true;
    if (this.metronomeOn) this.startScheduler();
  }

  pause(): void {
    if (!this.playing) return;
    this.offsetSec = this.currentTime;
    this.stopSources();
    this.stopScheduler();
    this.cancelCountIn();
    this.playing = false;
  }

  seek(seconds: number): void {
    const clamped = Math.max(0, Math.min(seconds, this.duration));
    this.offsetSec = clamped;
    // Post-seek beats must be (re)scheduled from the new position.
    this.nextBeatIdx = 0;
    if (this.playing) this.startSources(clamped);
  }

  get currentTime(): number {
    if (!this.playing) return this.offsetSec;
    // Song time advances `rate`× faster than wall-clock (tempo is applied via
    // each source's playbackRate), so scale the elapsed wall time by `rate`.
    const elapsed = (this.ctx.currentTime - this.startedAtCtxTime) * this.rate;
    return Math.min(this.duration, this.offsetSec + elapsed);
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  handleEnded(): void {
    this.stopSources();
    this.stopScheduler();
    this.playing = false;
    this.offsetSec = 0;
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopSources();
    this.stopScheduler();
    this.cancelCountIn();
    this.master.disconnect();
    this.stretch?.disconnect();
    void this.ctx.close();
  }
  private startSources(fromOffset: number): void {
    this.stopSources();
    const when = this.ctx.currentTime;
    if (this.original) {
      const source = this.ctx.createBufferSource();
      source.buffer = this.original.buffer;
      source.playbackRate.value = this.rate;
      source.connect(this.original.gain);
      if (fromOffset < this.original.buffer.duration)
        source.start(when, fromOffset);
      this.originalSource = source;
      this.startedAtCtxTime = when;
      this.offsetSec = fromOffset;
      return;
    }
    for (const [kind, buffer] of this.buffers) {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = this.rate;
      source.connect(this.gains.get(kind)!);
      if (fromOffset < buffer.duration) source.start(when, fromOffset);
      this.sources.set(kind, source);
    }
    this.startedAtCtxTime = when;
    this.offsetSec = fromOffset;
  }

  private originalSource: AudioBufferSourceNode | null = null;
  private stopSources(): void {
    if (this.originalSource) {
      try {
        this.originalSource.stop();
      } catch {
        // already stopped
      }
      this.originalSource.disconnect();
      this.originalSource = null;
    }
    for (const source of this.sources.values()) {
      try {
        source.stop();
      } catch {
        // already stopped
      }
      source.disconnect();
    }
    this.sources.clear();
  }
}
