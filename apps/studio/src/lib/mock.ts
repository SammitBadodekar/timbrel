import {
  songsFor,
  STEM_PRESETS,
  type BillingPeriod,
  type PlanState,
} from "@core/web";
import { validateModalStems, type StemKind } from "@core/stems";
import { computePeaks } from "@core/peaks";
import type { Lyrics } from "@core/lyrics";
import type {
  CheckoutRequest,
  Me,
  NewSong,
  ProjectState,
  SeparateResponse,
  SongDetail,
  SongSummary,
  StemEnergy,
  UploadResponse,
} from "./api-types";
import { ApiError } from "./errors";
import { encodeWav } from "./wav";

const key = "timbrel-mock-v1";
const blankProject = (): ProjectState => ({
  mixer: {},
  tempoKey: { tempoRatio: 1, semitones: 0 },
  loops: [],
  beatGridOffsetSec: 0,
});
/** Deterministic 32-bit hash (FNV-1a) so mock data is stable per song. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
/** Share of RMS energy per stem, as the API computes from the stem peaks. */
export function mockStemEnergy(id: string, stems: readonly StemKind[]): StemEnergy {
  const weights = stems.map((kind, i) => {
    const r = ((hash(`${id}:${kind}:${i}`) % 1000) / 1000) * 0.9 + 0.35;
    return r * (/vocal/.test(kind) ? 1.6 : kind === "other" ? 0.55 : 1);
  });
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  return Object.fromEntries(
    stems.map((kind, i) => [kind, Math.round((weights[i]! / total) * 1000) / 1000]),
  );
}
const initialSong: SongSummary = {
  id: "demo",
  title: "A little room to play",
  artist: "Timbrel Sessions",
  durationSec: 24,
  status: "ready",
  createdAt: new Date().toISOString(),
  bpm: 120,
  key: "C major",
  stems: [...STEM_PRESETS[0]!.stems, "other"],
  job: null,
  artworkUrl: null,
  stemEnergy: mockStemEnergy("demo", [...STEM_PRESETS[0]!.stems, "other"]),
};

/**
 * Billing (mock of `apps/api`): Free = one song; Pro has a monthly allowance
 * (`VITE_MOCK_ALLOWANCE`, default 150 like `MONTHLY_SONG_ALLOWANCE`) that
 * refills on the subscription's monthly anniversary. Units: 1–6 stems = 1,
 * 7–12 = 2. Cancelled jobs give their units back.
 */
export const MOCK_ALLOWANCE =
  Number(import.meta.env.VITE_MOCK_ALLOWANCE) > 0
    ? Number(import.meta.env.VITE_MOCK_ALLOWANCE)
    : 150;
export interface MockPlan {
  tier: "free" | "pro";
  period: BillingPeriod | null;
  status: PlanState["status"];
  /** ISO: the subscription start (allowance months are anchored to it). */
  startedAt: string | null;
  /** Units used this allowance month (Pro). */
  used: number;
  freeSongUsed: boolean;
}
interface MockCheckout {
  period: BillingPeriod;
  at: number;
  outcome: "success" | "cancel" | "fail";
}
interface MockState {
  plan: MockPlan;
  songs: SongSummary[];
  projects: Record<string, ProjectState>;
  started: Record<string, number>;
  checkout?: MockCheckout | null;
}
const freePlan = (): MockPlan => ({
  tier: "free",
  period: null,
  status: null,
  startedAt: null,
  used: 0,
  freeSongUsed: false,
});
const initial = (): MockState => ({
  plan: freePlan(),
  songs: [initialSong],
  projects: {},
  started: {},
  checkout: null,
});
/** Older seeds (credit era) have no plan: they start on Free, song unused. */
function normalize(raw: Partial<MockState> | null): MockState {
  if (!raw || !Array.isArray(raw.songs)) return initial();
  return {
    plan: { ...freePlan(), ...(raw.plan || {}) },
    songs: raw.songs,
    projects: raw.projects || {},
    started: raw.started || {},
    checkout: raw.checkout || null,
  };
}
const state: MockState = (() => {
  try {
    return normalize(JSON.parse(localStorage.getItem(key) || "null"));
  } catch {
    return initial();
  }
})();
const save = () => localStorage.setItem(key, JSON.stringify(state));
export const mockLogin = () => localStorage.setItem("timbrel-mock-auth", "1");
export const mockLogout = () => localStorage.removeItem("timbrel-mock-auth");

/** The next monthly anniversary of `startedAt` after now. */
function nextRefill(startedAt: string, now = new Date()) {
  const start = new Date(startedAt);
  const at = new Date(now);
  at.setHours(0, 0, 0, 0);
  const day = start.getDate();
  const candidate = (y: number, m: number) => {
    const last = new Date(y, m + 1, 0).getDate();
    return new Date(y, m, Math.min(day, last));
  };
  let next = candidate(at.getFullYear(), at.getMonth());
  if (next <= now) next = candidate(at.getFullYear(), at.getMonth() + 1);
  return next;
}
function settleCheckout() {
  const c = state.checkout;
  // The provider webhook lands a moment after the return redirect.
  if (!c || c.outcome !== "success" || Date.now() - c.at < 1200) return;
  state.plan = {
    ...state.plan,
    tier: "pro",
    period: c.period,
    status: "active",
    startedAt: new Date().toISOString(),
    used: 0,
  };
  state.checkout = null;
  save();
}
export function mockPlanState(): PlanState {
  const p = state.plan;
  if (p.tier === "free")
    return {
      tier: "free",
      period: null,
      status: null,
      refillsAt: null,
      periodEndsAt: null,
      usage: {
        fraction: p.freeSongUsed ? 1 : 0,
        level: p.freeSongUsed ? "out" : "plenty",
      },
      freeSongAvailable: !p.freeSongUsed,
    };
  const started = p.startedAt || new Date().toISOString();
  const refill = nextRefill(started);
  const end = new Date(started);
  end.setFullYear(end.getFullYear() + (p.period === "monthly" ? 0 : 1));
  if (p.period === "monthly") end.setTime(refill.getTime());
  while (end.getTime() <= Date.now()) end.setFullYear(end.getFullYear() + 1);
  const fraction = Math.min(1, p.used / MOCK_ALLOWANCE);
  const endsFirst = p.status === "canceling" && end <= refill;
  return {
    tier: "pro",
    period: p.period,
    status: p.status,
    refillsAt: endsFirst ? null : refill.toISOString(),
    periodEndsAt: end.toISOString(),
    usage: {
      fraction,
      level: fraction >= 1 ? "out" : fraction >= 0.8 ? "low" : "plenty",
    },
    freeSongAvailable: false,
  };
}
const artwork = new Map<string, string>();
/** Mock Spotify thumbnail: a deterministic "album art" image (data URL). */
export function mockArtwork(seed: string) {
  const h = hash(seed),
    hue = h % 360,
    hue2 = (hue + 40 + (h % 140)) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 55%)"/><stop offset="1" stop-color="hsl(${hue2} 60% 22%)"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="${90 + (h % 120)}" cy="${100 + ((h >> 8) % 100)}" r="${50 + ((h >> 4) % 50)}" fill="hsl(${hue2} 90% 70% / .85)"/><rect x="0" y="210" width="300" height="90" fill="rgb(0 0 0 / .35)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
const assets = new Map<string, Promise<NonNullable<SongDetail["files"]>>>();
function find(id: string) {
  const song = state.songs.find((s) => s.id === id);
  if (!song) throw new Error("Song not found.");
  return song;
}
/**
 * Mock link import (VITE_MOCK=1). Spotify-only like the API. Track ids that
 * start with "0" fail on the first attempt ("temporarily unavailable") and
 * succeed on retry, so the failure + Retry path can be demoed and tested.
 */
const IMPORT_CATALOG = [
  { title: "Night Drive", artist: "Timbrel Sessions" },
  { title: "Paper Lanterns", artist: "The Quiet Hours" },
  { title: "Low Tide", artist: "Mara Vale" },
];
const imports: Record<string, { trackId: string; attempt: number }> = {};
export function parseMockSpotifyLink(text: string): string {
  const uri = /spotify:([a-z]+):([A-Za-z0-9]{22})/i.exec(text);
  const web =
    /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?([a-z]+)\/([A-Za-z0-9]{22})/i.exec(
      text,
    );
  const [, kind, id] = uri ?? web ?? [];
  if (kind?.toLowerCase() === "track" && id) return id;
  const names: Record<string, string> = {
    album: "an album",
    playlist: "a playlist",
    artist: "an artist page",
    episode: "a podcast episode",
    show: "a podcast",
  };
  if (kind && names[kind.toLowerCase()])
    throw Object.assign(
      new Error(
        `That’s ${names[kind.toLowerCase()]} on Spotify. Paste a link to a single song.`,
      ),
      { status: 400 },
    );
  throw Object.assign(new Error("Paste a Spotify song link."), {
    status: 400,
  });
}
function advanceImport(song: SongSummary) {
  const start = state.started[song.id],
    job = imports[song.id];
  if (song.status !== "importing" || !start) return;
  const elapsed = Date.now() - start;
  const trackId = job?.trackId ?? song.source?.url.split("/").pop() ?? "x";
  if (elapsed > 900 && song.title === "Spotify song") {
    const pick = IMPORT_CATALOG[(trackId.charCodeAt(1) || 0) % IMPORT_CATALOG.length]!;
    song.title = pick.title;
    song.artist = pick.artist;
    song.durationSec = 24;
  }
  if (elapsed > 2600) {
    if (!song.artworkUrl) song.artworkUrl = mockArtwork(trackId);
    if (trackId.startsWith("0") && (job?.attempt ?? 1) === 1) {
      song.status = "import_failed";
      song.importError =
        "Import is temporarily unavailable. Try again later, or upload the file.";
    } else {
      song.status = "uploaded";
      song.importError = null;
    }
    delete state.started[song.id];
  }
  save();
}
function advance(song: SongSummary) {
  advanceImport(song);
  const start = state.started[song.id];
  if (song.status !== "processing" || !start || !song.job) return;
  const p = Math.min(1, (Date.now() - start) / 6000);
  song.job.progress = Math.max(song.job.progress, p);
  song.job.stage = (
    [
      "queued",
      "downloading",
      "separating",
      "encoding",
      "analysing",
      "uploading",
    ] as const
  )[Math.min(5, Math.floor(p * 6))]!;
  if (p === 1) {
    song.status = "ready";
    song.stems = [...song.job.stems, "other"];
    song.job.status = "done";
    // Fixed analysis: the mixer e2e relies on C major at 120 bpm.
    song.bpm = 120;
    song.key = "C major";
    song.stemEnergy = mockStemEnergy(song.id, song.stems);
  }
  save();
}
async function makeAssets(song: SongSummary) {
  const sampleRate = 22050,
    duration = song.durationSec || 24;
  const ctx = new OfflineAudioContext(
    2,
    Math.ceil(duration * sampleRate),
    sampleRate,
  );
  const stems: NonNullable<SongDetail["files"]>["stems"] = {},
    peaks: Partial<Record<StemKind, number[]>> = {};
  for (const [index, kind] of song.stems.entries()) {
    const buffer = ctx.createBuffer(
      2,
      Math.ceil(duration * sampleRate),
      sampleRate,
    );
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch),
        hz = [261.63, 130.81, 65.41, 329.63, 392, 523.25, 196][index % 7]!;
      for (let i = 0; i < data.length; i++) {
        const t = i / sampleRate,
          envelope = 0.5 + 0.5 * Math.sin(t * Math.PI * 4 + index);
        data[i] =
          Math.sin(t * 2 * Math.PI * hz) *
          envelope *
          0.065 *
          Math.min(1, t * 8, (duration - t) * 8);
      }
    }
    peaks[kind] = computePeaks([buffer.getChannelData(0)], 2000).map(
      (p) => p * 8,
    );
    const url = URL.createObjectURL(encodeWav(buffer, 16));
    // Mock downloads are honestly named WAV in the export panel (real API uses FLAC).
    stems[kind] = { stream: url, flac: url };
  }
  return {
    stems,
    peaks: URL.createObjectURL(
      new Blob(
        [
          JSON.stringify({
            version: 1,
            buckets: 2000,
            durationSec: duration,
            stems: peaks,
          }),
        ],
        { type: "application/json" },
      ),
    ),
  };
}
function analysis(song: SongSummary): NonNullable<SongDetail["analysis"]> {
  const duration = song.durationSec || 24;
  return {
    version: 1,
    bpm: song.bpm || 120,
    key: song.key || "C major",
    beatTimes: Array.from({ length: Math.ceil(duration * 2) }, (_, i) => i / 2),
    downbeatTimes: Array.from(
      { length: Math.ceil(duration / 2) },
      (_, i) => i * 2,
    ),
    chords: Array.from({ length: Math.ceil(duration / 2) }, (_, i) => ({
      startSec: i * 2,
      endSec: Math.min(duration, (i + 1) * 2),
      label: ["C", "Am", "F", "G"][i % 4]!,
    })),
    sections: ["A", "B", "C"].map((label, i) => ({
      startSec: (duration * i) / 3,
      endSec: (duration * (i + 1)) / 3,
      label,
    })),
  };
}
export const mock = {
  async me(): Promise<Me> {
    if (!localStorage.getItem("timbrel-mock-auth"))
      throw Object.assign(new Error("Please sign in."), { status: 401 });
    settleCheckout();
    return {
      user: {
        id: "mock-musician",
        email: "musician@example.test",
        name: "Alex",
        image: null,
      },
      plan: mockPlanState(),
      features: { linkImport: true },
    };
  },
  async songs() {
    state.songs.forEach(advance);
    return { songs: structuredClone(state.songs) };
  },
  async song(id: string): Promise<SongDetail> {
    const song = find(id);
    advance(song);
    if (song.status !== "ready")
      return {
        song: structuredClone(song),
        project: state.projects[id] || blankProject(),
        analysis: null,
        analysisPending: false,
        result: null,
        files: null,
        original: null,
      };
    if (!assets.has(id)) assets.set(id, makeAssets(song));
    return {
      song: structuredClone(song),
      project: structuredClone(state.projects[id] || blankProject()),
      analysis: analysis(song),
      result: {
        version: 1,
        model: "Mock tones",
        durationSec: song.durationSec || 24,
        sampleRate: 22050,
        mixGain: 1,
        stems: song.stems,
        processingSeconds: 6,
      },
      files: await assets.get(id)!,
      analysisPending: false,
      original: null,
    };
  },
  async createSong(input: NewSong): Promise<UploadResponse> {
    const song: SongSummary = {
      id: crypto.randomUUID(),
      title: input.title,
      artist: input.artist || null,
      durationSec: input.durationSec,
      status: "awaiting_upload",
      createdAt: new Date().toISOString(),
      bpm: null,
      key: null,
      stems: [],
      job: null,
      artworkUrl: null,
      stemEnergy: null,
    };
    state.songs.unshift(song);
    save();
    return {
      song: structuredClone(song),
      upload: { url: "mock://upload", headers: {} },
      ...(input.artwork ? { artworkUploadUrl: "mock://artwork" } : {}),
    };
  },
  async importSong(url: string) {
    const trackId = parseMockSpotifyLink(url);
    if (state.songs.filter((s) => s.status === "importing").length >= 2)
      throw Object.assign(
        new Error("Two songs are already importing. Wait for one to finish."),
        { status: 429 },
      );
    const song: SongSummary = {
      id: crypto.randomUUID(),
      title: "Spotify song",
      artist: null,
      durationSec: null,
      status: "importing",
      createdAt: new Date().toISOString(),
      bpm: null,
      key: null,
      stems: [],
      job: null,
      source: {
        provider: "spotify",
        url: `https://open.spotify.com/track/${trackId}`,
      },
      coverUrl: null,
      importError: null,
    };
    imports[song.id] = { trackId, attempt: 1 };
    state.started[song.id] = Date.now();
    state.songs.unshift(song);
    save();
    return { song: structuredClone(song) };
  },
  async retryImport(id: string) {
    const song = find(id);
    if (song.status !== "import_failed")
      throw Object.assign(new Error("This song isn’t waiting for an import."), {
        status: 409,
      });
    const trackId = song.source?.url.split("/").pop() ?? "x";
    imports[id] = { trackId, attempt: (imports[id]?.attempt ?? 1) + 1 };
    song.status = "importing";
    song.importError = null;
    state.started[id] = Date.now();
    save();
    return { song: structuredClone(song) };
  },
  async uploaded(id: string) {
    const song = find(id);
    song.status = "uploaded";
    save();
    return { song: structuredClone(song) };
  },
  async separate(id: string, selected: StemKind[]): Promise<SeparateResponse> {
    const stems = validateModalStems(selected),
      units = songsFor(stems.length);
    const song = find(id);
    if (song.status === "processing" || song.status === "ready")
      throw new ApiError(409, "This song is already separated.", {
        error: "already_separated",
      });
    const plan = state.plan;
    if (plan.tier === "free") {
      // The free song covers 1–6 stems; 7–12 needs Pro.
      if (plan.freeSongUsed || units > 1)
        throw new ApiError(402, "Timbrel Pro is needed for this split.", {
          error: "plan_required",
        });
      plan.freeSongUsed = true;
    } else if (plan.status === "past_due") {
      throw new ApiError(402, "Your plan is on hold.", {
        error: "plan_required",
      });
    } else {
      if (plan.used + units > MOCK_ALLOWANCE)
        throw new ApiError(402, "You’ve used this month’s songs.", {
          error: "allowance_exhausted",
        });
      plan.used += units;
    }
    song.status = "processing";
    song.job = {
      id: crypto.randomUUID(),
      status: "running",
      stage: "queued",
      progress: 0,
      message: null,
      stems,
      credits: units,
      createdAt: new Date().toISOString(),
    };
    state.started[id] = Date.now();
    save();
    return { separation: structuredClone(song.job), plan: mockPlanState() };
  },
  /** Cancelled jobs don't count: the units (or the free song) come back. */
  async cancelSeparation(id: string) {
    const song = find(id);
    if (song.status !== "processing" || !song.job)
      throw new ApiError(409, "This song isn’t separating.", {
        error: "not_cancelable",
      });
    const canceled = { ...structuredClone(song.job), status: "error" as const, errorCode: "canceled" as const, message: "Canceled" };
    if (state.plan.tier === "free") state.plan.freeSongUsed = false;
    else
      state.plan.used = Math.max(0, state.plan.used - (song.job.credits || 1));
    song.status = "uploaded";
    song.job = null;
    delete state.started[id];
    save();
    return { separation: canceled, plan: mockPlanState() };
  },
  async patchProject(id: string, patch: Partial<ProjectState>) {
    state.projects[id] = {
      ...(state.projects[id] || blankProject()),
      ...patch,
    };
    save();
    return { ok: true as const };
  },
  async patchSong(id: string, patch: { title?: string; artist?: string }) {
    Object.assign(find(id), patch);
    save();
    return { song: structuredClone(find(id)) };
  },
  async deleteSong(id: string) {
    state.songs = state.songs.filter((s) => s.id !== id);
    delete state.projects[id];
    delete state.started[id];
    const files = assets.get(id);
    assets.delete(id);
    if (files)
      void files.then((f) => {
        URL.revokeObjectURL(f.peaks);
        Object.values(f.stems).forEach(
          (s) => s && URL.revokeObjectURL(s.stream),
        );
      });
    save();
    return { ok: true as const };
  },
  async lyrics(_id: string): Promise<Lyrics> {
    return {
      synced: true,
      source: "Timbrel demo",
      lines: [
        { timeSec: 0, text: "Make a little room to play" },
        { timeSec: 8, text: "Find the part that moves you" },
        { timeSec: 16, text: "And make the song your own" },
      ],
    };
  },
  /**
   * Checkout simulation. `localStorage["timbrel-mock-checkout"]` picks the
   * provider's answer: "cancel", "fail", or (default) success, which the
   * "webhook" applies on a later `/me` (see settleCheckout).
   */
  async checkout(input: CheckoutRequest) {
    if (input.period !== "yearly" && input.period !== "monthly")
      throw new ApiError(400, "Choose a billing period.", { error: "invalid" });
    if (state.plan.tier === "pro" && state.plan.status !== "canceling")
      throw new ApiError(409, "You already have Timbrel Pro.", {
        error: "already_subscribed",
      });
    const pick = localStorage.getItem("timbrel-mock-checkout");
    const outcome = pick === "cancel" ? "cancel" : pick === "fail" ? "fail" : "success";
    state.checkout = { period: input.period, at: Date.now(), outcome };
    save();
    const status =
      outcome === "cancel" ? "canceled" : outcome === "fail" ? "failed" : "succeeded";
    return { url: `/billing/return?status=${status}` };
  },
  async portal() {
    if (state.plan.tier !== "pro")
      throw new ApiError(404, "There’s no subscription to manage.", {
        error: "no_subscription",
      });
    // Stand-in for the Dodo portal: cancel at period end, then come back.
    state.plan.status = "canceling";
    save();
    return { url: "/billing/return?status=portal" };
  },
  /** Mock of the signed artwork PUT: keeps the image for this session. */
  async storeArtwork(id: string, image: Blob) {
    const song = find(id);
    const url =
      image.size < 150_000
        ? await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(image);
          })
        : URL.createObjectURL(image);
    artwork.set(id, url);
    song.artworkUrl = url;
    save();
  },
};
