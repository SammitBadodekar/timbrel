/**
 * One envelope per voice, shared by the hero rays, the Split and Practice
 * lanes and the bento's sub-stems, so a stem reads as itself everywhere it
 * appears (same shape, same seed).
 *
 * Positions are musical: `bars` says how many 4/4 bars the window spans, and
 * every voice is shaped against that grid.
 *
 * - vocals: 3–4 phrases per 8 bars, ~30% silence between them
 * - drums: sparse transients on the beat, each decaying to near silence
 * - kick / snare: beats 1 and 3 / beats 2 and 4 only
 * - cymbals: dense eighth-note ticks at about 40%
 * - backing: 60% of the lead, singing only where the lead rests
 * - bass: a sustained body, re-struck each bar
 * - guitar: strums on the beat that ring and decay
 * - piano: an attack and decay on each chord (every 2 beats)
 * - synth: a steady pad with one filter swell
 * - strings: long 2-bar swells, a bar out of phase with the synth's swell
 */
export type Voice =
  | "vocals"
  | "drums"
  | "bass"
  | "guitar"
  | "piano"
  | "synth"
  | "strings"
  | "other"
  | "mix"
  | "kick"
  | "snare"
  | "cymbals"
  | "lead"
  | "backing"
  | "rhythm"
  | "leadguitar";

/** mulberry32: the same seed draws the same waveform on every render. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fixed seed per voice, so a stem's detail matches wherever it's drawn. */
export const VOICE_SEED: Record<Voice, number> = {
  vocals: 311,
  drums: 341,
  bass: 353,
  guitar: 323,
  piano: 337,
  synth: 367,
  strings: 379,
  other: 383,
  mix: 307,
  kick: 401,
  snare: 409,
  cymbals: 419,
  lead: 311,
  backing: 431,
  rhythm: 443,
  leadguitar: 457,
};

const hit = (since: number, decay: number) => (since < 0 ? 0 : Math.exp(-since * decay));

/** Vocal phrases: 1.6 bars sung, 0.65 bar rest (~29% silence). */
const PHRASE = 2.25;
const SUNG = 1.6;
function vocalPhase(bar: number, offset = 0) {
  const p = (((bar + offset) % PHRASE) + PHRASE) % PHRASE;
  return p;
}

/**
 * Amplitude (0..1) of `voice` at musical position `bar` (0-based, fractional).
 * `sm` is a smoothed random detail value in 0..1.
 */
export function amp(voice: Voice, bar: number, sm: number, opts: { swellAt?: number } = {}): number {
  const beat = bar * 4;
  const inBeat = beat - Math.floor(beat);
  const beatNo = Math.floor(beat) % 4;
  switch (voice) {
    case "vocals":
    case "lead": {
      const p = vocalPhase(bar);
      if (p >= SUNG) return 0.035;
      const shape = Math.sin((p / SUNG) * Math.PI) ** 0.3;
      return (0.42 + 0.58 * sm) * shape;
    }
    case "backing": {
      // Answers the lead in its rests, at 60%.
      const p = vocalPhase(bar);
      if (p < SUNG + 0.04) return 0.03;
      const u = (p - SUNG) / (PHRASE - SUNG);
      return 0.6 * (0.55 + 0.45 * sm) * Math.sin(u * Math.PI) ** 0.45;
    }
    case "drums": {
      const accent = beatNo === 0 ? 1 : beatNo === 2 ? 0.78 : 0.56;
      return Math.max(0.05, accent * hit(inBeat, 9) * (0.88 + 0.12 * sm));
    }
    case "kick": {
      if (beatNo % 2 === 1) return 0.04;
      return Math.max(0.04, (beatNo === 0 ? 1 : 0.86) * hit(inBeat, 7));
    }
    case "snare": {
      if (beatNo % 2 === 0) return 0.04;
      return Math.max(0.04, 0.92 * hit(inBeat, 8) * (0.9 + 0.1 * sm));
    }
    case "cymbals": {
      const half = (beat * 2) % 1;
      return 0.4 * (0.12 + 0.88 * hit(half, 4)) * (0.8 + 0.2 * sm);
    }
    case "bass": {
      const inBar = bar - Math.floor(bar);
      return (0.6 + 0.16 * sm) * (inBar < 0.06 ? 0.86 : 1);
    }
    case "rhythm": {
      // Eighth-note strums, each choked quickly.
      const half = (beat * 2) % 1;
      return Math.max(0.12, (beatNo % 2 === 0 && half < 0.5 ? 0.85 : 0.62) * hit(half, 3.2) * (0.75 + 0.25 * sm));
    }
    case "leadguitar": {
      // A melody: phrases of held notes, a breath between them.
      const p = vocalPhase(bar, 0.9);
      if (p >= SUNG) return 0.05;
      return (0.5 + 0.5 * sm) * (0.45 + 0.55 * hit(inBeat * 0.5, 1.6)) * Math.sin((p / SUNG) * Math.PI) ** 0.4;
    }
    case "guitar": {
      return Math.max(0.2, (beatNo % 2 === 0 ? 0.92 : 0.7) * (0.32 + 0.68 * hit(inBeat, 2.6)) * (0.7 + 0.3 * sm));
    }
    case "piano": {
      const since = (beat % 2) / 2;
      return Math.max(0.1, 0.95 * (0.14 + 0.86 * hit(since, 2.4)) * (0.82 + 0.18 * sm));
    }
    case "synth": {
      const at = opts.swellAt ?? 4;
      const swell = Math.exp(-(((bar - at) / 0.9) ** 2));
      return (0.42 + 0.48 * swell) * (0.9 + 0.1 * sm);
    }
    case "strings": {
      // 2-bar swells peaking on odd bars, so they sit between the synth's.
      const at = opts.swellAt ?? 4;
      const ph = (bar - at - 1) / 2;
      return (0.22 + 0.66 * Math.cos(ph * Math.PI) ** 2) * (0.88 + 0.12 * sm);
    }
    case "other":
      return 0.18 + 0.2 * sm;
    case "mix":
    default:
      return 0.45 + 0.55 * sm;
  }
}

const JITTER: Record<Voice, number> = {
  vocals: 0.5,
  lead: 0.5,
  backing: 0.5,
  drums: 0.6,
  kick: 0.4,
  snare: 0.5,
  cymbals: 0.6,
  bass: 0.2,
  guitar: 0.5,
  rhythm: 0.5,
  leadguitar: 0.5,
  piano: 0.3,
  synth: 0.25,
  strings: 0.22,
  other: 0.4,
  mix: 0.5,
};

/** Amplitudes for `n` evenly spaced samples across `bars` bars. */
export function envelope(
  voice: Voice,
  n: number,
  opts: { bars: number; seed?: number; startBar?: number; swellAt?: number },
): number[] {
  const rnd = seeded(opts.seed ?? VOICE_SEED[voice]);
  const j = JITTER[voice];
  const out: number[] = [];
  let sm = 0.5;
  for (let i = 0; i < n; i++) {
    sm = sm * (1 - j) + rnd() * j;
    const bar = (opts.startBar ?? 0) + ((i + 0.5) / n) * opts.bars;
    out.push(amp(voice, bar, sm, { swellAt: opts.swellAt }));
  }
  return out;
}
