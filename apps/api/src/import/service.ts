/**
 * "Import a song from a link" (Spotify only). The request creates an
 * `importing` song immediately and queues the work; the worker resolves the
 * track, matches the public YouTube upload, downloads it with yt-dlp and puts
 * it at the song's normal inputKey, leaving an ordinary `uploaded` song that
 * the existing separation flow handles unchanged.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, count, eq, isNull, notInArray, sql } from "drizzle-orm";
import {
  buildYtSearchQuery,
  pickBestYtCandidate,
  MAX_SONG_SECONDS,
  MAX_UPLOAD_BYTES,
} from "@timbrel/core";
import type { Transaction } from "../db";
import { songs } from "../db/schema";
import { ApiError } from "../errors";
import {
  ARTWORK_TYPES,
  MAX_ARTWORK_BYTES,
  artworkKey,
  type StudioService,
} from "../service";
import { ImportFailure, toImportFailure } from "./errors";
import { parseSpotifyLink, type SpotifyLink } from "./link";
import { RateLimiter, WorkQueue } from "./queue";
import type { ResolvedTrack } from "./resolve";
import type { AudioDownloader } from "./ytdlp";

/**
 * True when a downloaded file is plausibly the linked recording: within
 * 8 s or 5 % of the Spotify duration, whichever is larger. Unknown lengths
 * pass, since there is nothing to compare.
 */
export function durationMatches(
  actual: number | null | undefined,
  expected: number | null | undefined,
) {
  if (actual == null || expected == null) return true;
  return Math.abs(actual - expected) <= Math.max(8, expected * 0.05);
}

export interface LinkImportDeps {
  enabled: boolean;
  resolve: (link: SpotifyLink) => Promise<ResolvedTrack>;
  downloader: AudioDownloader;
  /** Imports per user per hour (default 10). */
  hourlyLimit?: number;
  /** Simultaneous imports per user (default 2). */
  perUser?: number;
  /** Imports running at once on this server (default 2). */
  concurrency?: number;
  /** Whole-import deadline (default 5 minutes). */
  timeoutMs?: number;
  log?: (...args: unknown[]) => void;
  /** Fetch used to save the cover art (tests inject a fake). */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
}

/** Image CDNs a Spotify/Odesli/YouTube thumbnail can come from. */
const ARTWORK_HOSTS = [
  "scdn.co",
  "spotifycdn.com",
  "ytimg.com",
  "googleusercontent.com",
  "mzstatic.com",
];
export function isArtworkUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      ARTWORK_HOSTS.some(
        (host) => url.hostname === host || url.hostname.endsWith(`.${host}`),
      )
    );
  } catch {
    return false;
  }
}

const SEARCH_RESULTS = 5;
export const IMPORTING_PLACEHOLDER = "Spotify song";

/** Rejects with a JSON body the SPA shows as is ({ error, message }). */
const reject = (status: number, error: string, message: string): never => {
  throw new ApiError(status, { error, message });
};

export class LinkImporter {
  readonly queue: WorkQueue;
  readonly limiter: RateLimiter;
  /** Songs this process is importing; anything else marked importing is orphaned. */
  private readonly inFlight = new Set<string>();
  private readonly log: (...args: unknown[]) => void;
  constructor(
    private readonly service: StudioService,
    private readonly deps: LinkImportDeps,
  ) {
    this.queue = new WorkQueue(deps.concurrency ?? 2);
    this.limiter = new RateLimiter(
      deps.hourlyLimit ?? 10,
      60 * 60_000,
      () => this.service.now,
    );
    this.log = deps.log ?? ((...args) => console.error("[import]", ...args));
  }

  get enabled() {
    return this.deps.enabled;
  }

  private get db() {
    return this.service.db;
  }

  private guard() {
    if (!this.deps.enabled)
      reject(
        404,
        "link_import_disabled",
        "Importing from a link is turned off.",
      );
  }

  /** Per-user concurrency + rate limit, then reserve under an advisory lock. */
  private async admit<T>(
    userId: string,
    create: (tx: Transaction) => Promise<T>,
  ) {
    if (this.queue.full)
      reject(
        503,
        "import_busy",
        "Lots of imports right now. Try again in a minute.",
      );
    return this.db.transaction(async (tx) => {
      // Serialises one user's concurrent requests so the count below is exact.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`import:${userId}`}))`,
      );
      const [{ value } = { value: 0 }] = await tx
        .select({ value: count() })
        .from(songs)
        .where(
          and(
            eq(songs.userId, userId),
            eq(songs.status, "importing"),
            isNull(songs.deletedAt),
          ),
        );
      if (value >= (this.deps.perUser ?? 2))
        reject(
          429,
          "too_many_imports",
          "Two songs are already importing. Wait for one to finish.",
        );
      if (!this.limiter.take(userId))
        reject(
          429,
          "import_rate_limited",
          "You’ve imported a lot of songs this hour. Try again later, or upload the file.",
        );
      try {
        return await create(tx);
      } catch (error) {
        this.limiter.refund(userId);
        throw error;
      }
    });
  }

  async start(userId: string, input: string) {
    this.guard();
    let link: SpotifyLink;
    try {
      link = parseSpotifyLink(input);
    } catch (error) {
      const failure = toImportFailure(error);
      return reject(400, failure.code, failure.userMessage);
    }
    const id = crypto.randomUUID();
    this.inFlight.add(id);
    try {
      await this.admit(userId, (tx) =>
        tx.insert(songs).values({
          id,
          userId,
          title: IMPORTING_PLACEHOLDER,
          inputKey: `uploads/${userId}/${id}/source`,
          size: 0,
          mime: "audio/webm",
          status: "importing",
          sourceProvider: "spotify",
          sourceUrl: link.url,
        }),
      );
    } catch (error) {
      this.inFlight.delete(id);
      throw error;
    }
    this.enqueue(id, userId, link);
    await this.service.publishSong(id);
    const song = await this.service.ownedSong(id, userId);
    return { song: await this.service.summary(song) };
  }

  async retry(id: string, userId: string) {
    this.guard();
    const song = await this.service.ownedSong(id, userId);
    if (song.status !== "import_failed" || !song.sourceUrl)
      return reject(
        409,
        "not_retryable",
        "This song isn’t waiting for an import.",
      );
    const link = parseSpotifyLink(song.sourceUrl);
    this.inFlight.add(id);
    try {
      await this.admit(userId, async (tx) => {
        const [updated] = await tx
          .update(songs)
          .set({ status: "importing", importError: null })
          .where(and(eq(songs.id, id), eq(songs.status, "import_failed")))
          .returning();
        if (!updated)
          reject(409, "not_retryable", "This song is already importing.");
      });
    } catch (error) {
      this.inFlight.delete(id);
      throw error;
    }
    this.enqueue(id, userId, link);
    await this.service.publishSong(id);
    return {
      song: await this.service.summary(
        await this.service.ownedSong(id, userId),
      ),
    };
  }

  /** Resolves when the queue drains (tests). */
  idle() {
    return this.queue.idle();
  }

  private enqueue(id: string, userId: string, link: SpotifyLink) {
    void this.queue
      .run(() => this.process(id, userId, link))
      .catch((error) => this.log(id, "unhandled", error))
      .finally(() => this.inFlight.delete(id));
  }

  /** Song row update that only lands while the song is still importing. */
  private async patch(id: string, values: Partial<typeof songs.$inferInsert>) {
    const rows = await this.db
      .update(songs)
      .set(values)
      .where(
        and(
          eq(songs.id, id),
          eq(songs.status, "importing"),
          isNull(songs.deletedAt),
        ),
      )
      .returning({ id: songs.id });
    if (rows.length) await this.service.publishSong(id);
    return rows.length > 0;
  }

  async process(id: string, userId: string, link: SpotifyLink) {
    const dir = await mkdtemp(join(tmpdir(), "timbrel-import-"));
    const inputKey = `uploads/${userId}/${id}/source`;
    const deadline = this.deps.timeoutMs ?? 5 * 60_000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        this.work(id, link, dir, inputKey),
        new Promise<never>((_, rejectTimeout) => {
          timer = setTimeout(
            () =>
              rejectTimeout(
                new ImportFailure(
                  "timeout",
                  undefined,
                  `deadline ${deadline} ms`,
                ),
              ),
            deadline,
          );
        }),
      ]);
    } catch (error) {
      const failure = toImportFailure(error);
      this.log(id, failure.code, failure.detail ?? failure.message);
      await this.patch(id, {
        status: "import_failed",
        importError: failure.userMessage,
      }).catch((dbError) => this.log(id, "could not record failure", dbError));
    } finally {
      clearTimeout(timer);
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  private async work(
    id: string,
    link: SpotifyLink,
    dir: string,
    inputKey: string,
  ) {
    const track = await this.deps.resolve(link);
    if (track.durationSec != null && track.durationSec > MAX_SONG_SECONDS)
      throw new ImportFailure("too_long");
    const stillWanted = await this.patch(id, {
      title: track.title,
      artist: track.artists.join(", ") || null,
      durationSec: track.durationSec,
      coverUrl: track.coverUrl,
      sourceUrl: track.url,
    });
    if (!stillWanted) return; // Deleted while resolving.
    if (track.coverUrl) await this.saveArtwork(id, track.coverUrl);

    const searchBest = async () => {
      const wanted = {
        id: track.spotifyId,
        name: track.title,
        artists: track.artists,
        album: track.album,
        durationSec: track.durationSec,
        isrc: null,
        imageUrl: track.coverUrl,
      };
      const candidates = await this.deps.downloader.search(
        buildYtSearchQuery(wanted),
        SEARCH_RESULTS,
      );
      const best = pickBestYtCandidate(candidates, wanted);
      if (!best)
        throw new ImportFailure(
          "no_match",
          undefined,
          `no candidate for ${track.url}`,
        );
      if (best.durationSec != null && best.durationSec > MAX_SONG_SECONDS)
        throw new ImportFailure("too_long");
      return best.id;
    };

    const fromOdesli = Boolean(track.youtubeId);
    let videoId = track.youtubeId ?? (await searchBest());
    let audio = await this.deps.downloader.download(videoId, dir);
    // song.link often points at the official music video, which can carry an
    // intro, skit or outro. Stems of that would not be the song the user
    // linked, so a length mismatch falls back to the scored search.
    if (fromOdesli && !durationMatches(audio.durationSec, track.durationSec)) {
      console.warn(
        `[import] ${id}: song.link match ${videoId} is ${audio.durationSec}s vs ${track.durationSec}s on Spotify; searching instead`,
      );
      const alternative = await searchBest();
      if (alternative !== videoId) {
        await rm(audio.path, { force: true });
        videoId = alternative;
        audio = await this.deps.downloader.download(videoId, dir);
      }
    }

    if (audio.size <= 0)
      throw new ImportFailure("failed", undefined, "empty download");
    if (audio.size > MAX_UPLOAD_BYTES) throw new ImportFailure("too_large");
    const durationSec = audio.durationSec ?? track.durationSec;
    if (durationSec != null && durationSec > MAX_SONG_SECONDS)
      throw new ImportFailure("too_long");
    if (!audio.mime.startsWith("audio/"))
      throw new ImportFailure("failed", undefined, `mime ${audio.mime}`);

    await this.service.deps.storage.put(
      inputKey,
      Bun.file(audio.path),
      audio.mime,
    );
    const landed = await this.patch(id, {
      status: "uploaded",
      size: audio.size,
      mime: audio.mime,
      durationSec,
      importError: null,
    });
    // Deleted mid-download: don't leave the object behind.
    if (!landed)
      await this.service.deps.storage
        .deletePrefix(inputKey.replace(/source$/, ""))
        .catch((error) => this.log(id, "cleanup failed", error));
  }

  /**
   * Copies the track's cover into R2 so the SPA never hot-links Spotify.
   * Best effort: an import never fails because of its artwork.
   */
  private async saveArtwork(id: string, coverUrl: string) {
    if (!isArtworkUrl(coverUrl)) return;
    try {
      const [song] = await this.db
        .select({ userId: songs.userId })
        .from(songs)
        .where(eq(songs.id, id));
      if (!song) return;
      const request = this.deps.fetch ?? fetch;
      const response = await request(coverUrl, {
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const type = (response.headers.get("content-type") ?? "")
        .split(";")[0]!
        .trim()
        .toLowerCase();
      if (!(ARTWORK_TYPES as readonly string[]).includes(type))
        throw new Error(`type ${type}`);
      if (
        Number(response.headers.get("content-length") ?? 0) > MAX_ARTWORK_BYTES
      )
        throw new Error("too large");
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_ARTWORK_BYTES)
        throw new Error(`size ${bytes.byteLength}`);
      const key = artworkKey(song.userId, id);
      await this.service.deps.storage.put(
        key,
        new Blob([bytes], { type }),
        type,
      );
      const saved = await this.patch(id, { artworkKey: key });
      if (!saved)
        await this.service.deps.storage.deletePrefix(key).catch(() => {});
    } catch (error) {
      this.log(id, "artwork", error instanceof Error ? error.message : error);
    }
  }

  /**
   * Imports run in-process, so a restart loses them. Marks `importing` songs
   * this process isn't working on as failed so the user can retry.
   */
  async failOrphaned() {
    const active = [...this.inFlight];
    const rows = await this.db
      .update(songs)
      .set({
        status: "import_failed",
        importError: "The import was interrupted. Try again.",
      })
      .where(
        and(
          eq(songs.status, "importing"),
          active.length ? notInArray(songs.id, active) : undefined,
        ),
      )
      .returning({ id: songs.id });
    return rows.length;
  }
}
