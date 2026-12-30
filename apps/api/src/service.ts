import {
  and,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  sql,
} from "drizzle-orm";
import {
  songsFor,
  stemEnergyFromPeaks,
  outputKeys,
  parseLrc,
  validateModalStems,
  MAX_UPLOAD_BYTES,
  type ModalCallback,
  type Lyrics,
  type SongAnalysis,
  type StemKind,
} from "@timbrel/core";
import type { Database, Transaction } from "./db";
import {
  creditBalances,
  creditLedger,
  songs,
  separations,
  projects,
} from "./db/schema";
import type { ModalClient, StorageClient } from "./clients";
import { ApiError, fail } from "./errors";
import { reportError } from "./monitoring";
import { Billing, DEFAULT_MONTHLY_ALLOWANCE } from "./billing";
import { LiveUpdates } from "./live";
import {
  defaultProject,
  type ProjectState,
  type SongSummary,
  type SongDetail,
  type SeparationSummary,
} from "./types";
export interface ServiceDeps {
  db: Database;
  storage: StorageClient;
  modal: ModalClient;
  publicUrl: string;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  now?: () => number;
  /** Songs per allowance month on Pro (MONTHLY_SONG_ALLOWANCE, default 150). */
  monthlyAllowance?: number;
  /** Dodo products that are Timbrel Pro; other subscriptions are ignored. */
  proProductIds: readonly string[];
  /**
   * Live-update hub behind `GET /api/events`. Created on first use and kept
   * on this object, so every service built from the same deps (routes,
   * importer, sweeper) publishes to the same subscribers.
   */
  live?: LiveUpdates;
}
/** Largest artwork accepted (uploads and Spotify covers). */
export const MAX_ARTWORK_BYTES = 2 * 1024 * 1024;
export const ARTWORK_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ArtworkType = (typeof ARTWORK_TYPES)[number];
export const artworkKey = (userId: string, songId: string) =>
  `uploads/${userId}/${songId}/artwork`;
type Song = typeof songs.$inferSelect;
type Separation = typeof separations.$inferSelect;
const active = (sep: Separation) =>
  sep.status === "queued" || sep.status === "running";
export const separationSummary = (sep: Separation): SeparationSummary => ({
  id: sep.id,
  status: sep.status,
  stage: sep.stage,
  progress: sep.progress,
  message: sep.message,
  errorCode: sep.errorCode ?? null,
  stems: sep.stems,
  credits: sep.credits,
  createdAt: sep.createdAt.toISOString(),
});
/** Waiting this long for a GPU without any progress moves a job. */
export const STALL_MS = 90_000;
/** Stop moving jobs after this; the sweeper's timeouts take over. */
export const REQUEUE_WINDOW_MS = 8 * 60_000;
/** A pending analysis callback is given up on after this (stems stay done). */
export const ANALYSIS_TIMEOUT_MS = 10 * 60_000;
/** Song states whose original upload is in R2 (playable before the stems). */
const HAS_SOURCE = new Set<Song["status"]>([
  "uploaded",
  "processing",
  "ready",
  "failed",
]);
/** A queued job without a Modal call id is lost after this (API restarted). */
export const LOST_SUBMISSION_MS = 3 * 60_000;
/**
 * Jobs being handed to Modal right now, by separation id. Shared by every
 * StudioService in the process (routes and sweeper each have their own).
 */
const submissions = new Map<string, Promise<void>>();
/** Resolves once no job is being handed to Modal (shutdown, tests). */
export async function submissionsIdle() {
  while (submissions.size) await Promise.all(submissions.values());
}
export class StudioService {
  readonly billing: Billing;
  readonly live: LiveUpdates;
  constructor(readonly deps: ServiceDeps) {
    this.live = deps.live ??= new LiveUpdates();
    this.billing = new Billing(
      deps.db,
      () => this.now,
      deps.monthlyAllowance ?? DEFAULT_MONTHLY_ALLOWANCE,
      deps.proProductIds,
    );
  }
  get db() {
    return this.deps.db;
  }
  get now() {
    return this.deps.now?.() ?? Date.now();
  }
  async ensureBalance(userId: string, db: Database | Transaction = this.db) {
    await db
      .insert(creditBalances)
      .values({ userId, balance: 0 })
      .onConflictDoNothing();
  }
  async ownedSong(
    id: string,
    userId: string,
    db: Database | Transaction = this.db,
    lock = false,
    includeDeleted = false,
  ) {
    const query = db
      .select()
      .from(songs)
      .where(
        and(
          eq(songs.id, id),
          eq(songs.userId, userId),
          includeDeleted ? undefined : isNull(songs.deletedAt),
        ),
      );
    const song = (await (lock ? query.for("update") : query))[0];
    if (!song) fail(404, "not_found");
    return song;
  }
  async summary(
    song: Song,
    db: Database | Transaction = this.db,
  ): Promise<SongSummary> {
    const jobs = await db
      .select()
      .from(separations)
      .where(eq(separations.songId, song.id))
      .orderBy(desc(separations.createdAt), desc(separations.id));
    const successful = jobs.find((job) => job.status === "done");
    const artwork = song.artworkKey
      ? (() => {
          try {
            return this.deps.storage.presignGet(song.artworkKey!);
          } catch {
            return null; // storage not configured
          }
        })()
      : null;
    return {
      id: song.id,
      title: song.title,
      artist: song.artist,
      durationSec: song.durationSec,
      status: song.status,
      createdAt: song.createdAt.toISOString(),
      bpm: song.bpm,
      key: song.key,
      stems: successful?.result?.stems ?? [],
      job: jobs[0] ? separationSummary(jobs[0]) : null,
      source:
        song.sourceProvider && song.sourceUrl
          ? { provider: song.sourceProvider, url: song.sourceUrl }
          : null,
      coverUrl: song.coverUrl,
      artworkUrl: artwork,
      stemEnergy: successful?.stemEnergy ?? null,
      importError: song.importError,
    };
  }
  async listSongs(userId: string) {
    const rows = await this.db
      .select()
      .from(songs)
      .where(and(eq(songs.userId, userId), isNull(songs.deletedAt)))
      .orderBy(desc(songs.createdAt));
    return { songs: await Promise.all(rows.map((row) => this.summary(row))) };
  }
  /**
   * Sends the song's current summary to its owner's open event streams (and
   * `analysis` when its analysis landed). Never throws: live updates are a
   * nicety on top of polling.
   */
  async publishSong(songId: string, analysis = false) {
    try {
      const [song] = await this.db
        .select()
        .from(songs)
        .where(eq(songs.id, songId));
      if (!song || song.deletedAt || !this.live.watching(song.userId)) return;
      this.live.publish(song.userId, {
        event: "song",
        data: await this.summary(song),
      });
      if (analysis)
        this.live.publish(song.userId, { event: "analysis", data: { songId } });
    } catch (error) {
      console.warn(
        "[live]",
        songId,
        error instanceof Error ? error.message : error,
      );
    }
  }
  private announce(userId: string, summary: SongSummary) {
    this.live.publish(userId, { event: "song", data: summary });
    return summary;
  }
  async createSong(
    userId: string,
    input: {
      title: string;
      artist?: string;
      filename: string;
      size: number;
      mime: string;
      durationSec: number;
      artwork?: { contentType: ArtworkType; bytes: number };
    },
  ) {
    const id = crypto.randomUUID(),
      inputKey = `uploads/${userId}/${id}/source`;
    const upload = this.deps.storage.presignPut(inputKey, input.mime);
    const artworkUpload = input.artwork
      ? this.deps.storage.presignPut(
          artworkKey(userId, id),
          input.artwork.contentType,
        )
      : undefined;
    const [song] = await this.db
      .insert(songs)
      .values({
        id,
        userId,
        title: input.title,
        artist: input.artist ?? null,
        inputKey,
        size: input.size,
        mime: input.mime,
        durationSec: input.durationSec,
        artworkPending: input.artwork ?? null,
      })
      .returning();
    return {
      song: this.announce(userId, await this.summary(song!)),
      upload,
      ...(artworkUpload ? { artworkUploadUrl: artworkUpload.url } : {}),
    };
  }
  async uploaded(id: string, userId: string) {
    const result = await this.db.transaction(async (tx) => {
      const song = await this.ownedSong(id, userId, tx, true);
      if (song.status !== "awaiting_upload")
        return { song: await this.summary(song, tx) };
      let metadata: { size: number; type: string };
      try {
        metadata = await this.deps.storage.stat(song.inputKey);
      } catch {
        return fail(400, "upload_not_found");
      }
      if (
        metadata.size <= 0 ||
        metadata.size > MAX_UPLOAD_BYTES ||
        metadata.size !== song.size ||
        !metadata.type.toLowerCase().startsWith("audio/")
      ) {
        await this.deps.storage.deletePrefix(`uploads/${userId}/${id}/`);
        fail(400, "invalid_upload");
      }
      const artwork = await this.verifyArtwork(song);
      const [updated] = await tx
        .update(songs)
        .set({
          status: "uploaded",
          mime: metadata.type,
          artworkPending: null,
          ...(artwork ? { artworkKey: artwork } : {}),
        })
        .where(eq(songs.id, id))
        .returning();
      return { song: await this.summary(updated!, tx) };
    });
    this.announce(userId, result.song);
    return result;
  }
  /**
   * Checks a declared artwork upload against R2 (type, size, ≤ 2 MB). Returns
   * its key when valid; otherwise removes whatever landed and returns null.
   * Artwork is optional, so problems never fail the song.
   */
  private async verifyArtwork(song: Song) {
    if (!song.artworkPending) return null;
    const key = artworkKey(song.userId, song.id);
    let metadata: { size: number; type: string };
    try {
      metadata = await this.deps.storage.stat(key);
    } catch {
      return null; // not uploaded
    }
    const type = metadata.type.toLowerCase().split(";")[0]!.trim();
    if (
      metadata.size > 0 &&
      metadata.size <= MAX_ARTWORK_BYTES &&
      metadata.size === song.artworkPending.bytes &&
      (ARTWORK_TYPES as readonly string[]).includes(type)
    )
      return key;
    await this.deps.storage.deletePrefix(key).catch(() => {});
    return null;
  }
  async startSeparation(id: string, userId: string, requested: unknown) {
    let stems;
    try {
      stems = validateModalStems(requested);
    } catch (error) {
      return fail(
        400,
        error instanceof Error ? error.message : "invalid_stems",
      );
    }
    const units = songsFor(stems.length),
      separationId = crypto.randomUUID();
    const created = await this.db.transaction(async (tx) => {
      const song = await this.ownedSong(id, userId, tx, true);
      const [pending] = await tx
        .select()
        .from(separations)
        .where(
          and(
            eq(separations.songId, id),
            inArray(separations.status, ["queued", "running"]),
          ),
        );
      if (pending) fail(409, "separation_in_progress");
      if (
        song.status === "awaiting_upload" ||
        song.status === "importing" ||
        song.status === "import_failed"
      )
        fail(409, "upload_required");
      const decision = await this.billing.authorize(tx, userId, units);
      if ("error" in decision)
        throw new ApiError(402, { error: decision.error });
      const [separation] = await tx
        .insert(separations)
        .values({
          id: separationId,
          songId: id,
          stems,
          credits: units,
          plan: decision.plan,
        })
        .returning();
      await tx
        .update(songs)
        .set({ status: "processing" })
        .where(eq(songs.id, id));
      return { song, separation: separation! };
    });
    // Modal can take seconds to answer (its intake sleeps when idle), so the
    // response doesn't wait: the song page opens on the queued job.
    const submission = this.submitSeparation(created.song, separationId, stems)
      .catch((error) => console.error("[separate]", separationId, error))
      .finally(() => submissions.delete(separationId));
    submissions.set(separationId, submission);
    await this.publishSong(id);
    return {
      separation: separationSummary(created.separation),
      plan: await this.billing.plan(userId),
    };
  }
  /** Hands a new job to Modal; a refusal fails the job and gives it back. */
  private async submitSeparation(
    song: Song,
    separationId: string,
    stems: Separation["stems"],
  ) {
    let callId: string;
    try {
      ({ callId } = await this.deps.modal.start({
        separationId,
        inputKey: song.inputKey,
        stems,
        outputPrefix: `separations/${song.id}/${separationId}`,
        callbackUrl: `${this.deps.publicUrl}/api/internal/modal/${separationId}`,
      }));
      if (!callId) throw new Error("Missing Modal callId");
    } catch (error) {
      console.error("[separate] Modal refused", separationId, error);
      reportError(error, { source: "submitSeparation", separationId });
      await this.callback(separationId, {
        type: "error",
        message: "Could not start separation. Nothing was used.",
      });
      return;
    }
    const [saved] = await this.db
      .update(separations)
      .set({ modalCallId: callId })
      .where(eq(separations.id, separationId))
      .returning({ status: separations.status });
    // Canceled or deleted while Modal was answering: stop the GPU job too.
    if (saved?.status === "error")
      await this.deps.modal.cancel?.(callId).catch((error) => {
        console.warn("[cancel]", separationId, error);
        return false;
      });
  }
  /**
   * Gives a failed job's usage back. Free/Pro usage is counted from jobs that
   * didn't fail, so marking the job "error" is enough; only legacy credit-pack
   * jobs move a balance (once, keyed by the ledger's unique (reason, ref)).
   */
  /**
   * Cancels the song's latest separation while it is queued or running. The
   * job becomes "error"/"canceled", so its usage is given back like a failed
   * job (Pro allowance, the free song, or legacy credits). The DB change
   * commits first, so a late Modal callback finds an inactive job and is
   * ignored; then the Modal call is cancelled, best effort.
   */
  async cancelSeparation(id: string, userId: string) {
    const canceled = await this.db.transaction(async (tx) => {
      // Same lock order as start/callback/requeue: song, then separation.
      const song = await this.ownedSong(id, userId, tx, true);
      const [latest] = await tx
        .select()
        .from(separations)
        .where(eq(separations.songId, id))
        .orderBy(desc(separations.createdAt), desc(separations.id))
        .limit(1)
        .for("update");
      if (!latest || !active(latest)) fail(409, "not_cancelable");
      const [updated] = await tx
        .update(separations)
        .set({
          status: "error",
          errorCode: "canceled",
          message: "Canceled",
          updatedAt: new Date(this.now),
        })
        .where(eq(separations.id, latest.id))
        .returning();
      // Back to what the song was before this job.
      const [previous] = await tx
        .select({ id: separations.id })
        .from(separations)
        .where(and(eq(separations.songId, id), eq(separations.status, "done")))
        .limit(1);
      await tx
        .update(songs)
        .set({ status: previous ? "ready" : "uploaded" })
        .where(eq(songs.id, id));
      await this.refund(tx, latest, song.userId);
      return updated!;
    });
    if (canceled.modalCallId && this.deps.modal.cancel)
      await this.deps.modal.cancel(canceled.modalCallId).catch((error) => {
        console.warn("[cancel]", canceled.id, error);
        return false;
      });
    await this.publishSong(id);
    return {
      separation: separationSummary(canceled),
      plan: await this.billing.plan(userId),
    };
  }
  private async refund(tx: Transaction, sep: Separation, userId: string) {
    if (sep.plan !== "credits") return;
    const inserted = await tx
      .insert(creditLedger)
      .values({ userId, delta: sep.credits, reason: "refund", ref: sep.id })
      .onConflictDoNothing()
      .returning();
    if (inserted.length) {
      await tx
        .insert(creditBalances)
        .values({ userId, balance: 0 })
        .onConflictDoNothing();
      await tx
        .update(creditBalances)
        .set({ balance: sql`${creditBalances.balance} + ${sep.credits}` })
        .where(eq(creditBalances.userId, userId));
    }
  }
  async callback(id: string, event: ModalCallback) {
    if (event.type === "analysis") return this.analysisArrived(id, event.analysis);
    const [initial] = await this.db
      .select()
      .from(separations)
      .where(eq(separations.id, id));
    if (!initial) fail(404, "not_found");
    // Read peaks.json (uploaded before the done callback) outside the locks.
    const stemEnergy =
      event.type === "done" && active(initial)
        ? await this.stemEnergy(
            `separations/${initial.songId}/${initial.id}/peaks.json`,
          )
        : null;
    const changed = await this.db.transaction(async (tx) => {
      // Same lock order as start/delete: song, separation, balance.
      const [song] = await tx
        .select()
        .from(songs)
        .where(eq(songs.id, initial.songId))
        .for("update");
      const [sep] = await tx
        .select()
        .from(separations)
        .where(eq(separations.id, id))
        .for("update");
      if (!sep || !song || !active(sep) || song.deletedAt) return false;
      const updatedAt = new Date(this.now);
      if (event.type === "progress") {
        await tx
          .update(separations)
          .set({
            status: "running",
            stage: event.stage,
            progress: event.progress,
            message: event.message,
            updatedAt,
          })
          .where(eq(separations.id, id));
      } else if (event.type === "done") {
        // Stems first: playable now; key/chords/sections may follow in an
        // `analysis` callback (analysisPending), bpm/beats are usually here.
        await tx
          .update(separations)
          .set({
            status: "done",
            progress: 1,
            result: event.result,
            analysis: event.analysis,
            analysisPendingSince: event.analysisPending ? updatedAt : null,
            stemEnergy,
            message: null,
            updatedAt,
          })
          .where(eq(separations.id, id));
        await tx
          .update(songs)
          .set({
            status: "ready",
            durationSec: event.result.durationSec,
            bpm: event.analysis?.bpm ?? null,
            key: event.analysis?.key ?? null,
          })
          .where(eq(songs.id, song.id));
      } else {
        await tx
          .update(separations)
          .set({ status: "error", message: event.message, updatedAt })
          .where(eq(separations.id, id));
        await tx
          .update(songs)
          .set({ status: "failed" })
          .where(eq(songs.id, song.id));
        await this.refund(tx, sep, song.userId);
      }
      return true;
    });
    if (changed) await this.publishSong(initial.songId);
    return { ok: true as const };
  }
  /**
   * The full analysis of a finished split (after a `done` with
   * analysisPending). Idempotent, so Modal may retry it; ignored unless the
   * split is done. Replaces the stored analysis and, when this is the song's
   * latest finished split, its bpm/key. Also accepted after the timeout gave
   * up waiting: late chords are still better than none.
   */
  private async analysisArrived(id: string, analysis: SongAnalysis) {
    const [initial] = await this.db
      .select({ songId: separations.songId })
      .from(separations)
      .where(eq(separations.id, id));
    if (!initial) fail(404, "not_found");
    const changed = await this.db.transaction(async (tx) => {
      // Same lock order as the other callbacks: song, then separation.
      const [song] = await tx
        .select()
        .from(songs)
        .where(eq(songs.id, initial.songId))
        .for("update");
      const [sep] = await tx
        .select()
        .from(separations)
        .where(eq(separations.id, id))
        .for("update");
      if (!sep || !song || sep.status !== "done" || song.deletedAt)
        return false;
      await tx
        .update(separations)
        .set({ analysis, analysisPendingSince: null })
        .where(eq(separations.id, id));
      const [latest] = await tx
        .select({ id: separations.id })
        .from(separations)
        .where(
          and(eq(separations.songId, song.id), eq(separations.status, "done")),
        )
        .orderBy(desc(separations.createdAt), desc(separations.id))
        .limit(1);
      if (latest?.id === sep.id)
        await tx
          .update(songs)
          .set({ bpm: analysis.bpm, key: analysis.key })
          .where(eq(songs.id, song.id));
      return true;
    });
    if (changed) await this.publishSong(initial.songId, true);
    return { ok: true as const };
  }
  /** Stem energy shares from a separation's peaks.json; null if unreadable. */
  private async stemEnergy(
    key: string,
  ): Promise<Partial<Record<StemKind, number>> | null> {
    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const raw = await Promise.race([
        this.deps.storage.read(key),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("timed out")), 10_000);
        }),
      ]).finally(() => clearTimeout(timer));
      const parsed = JSON.parse(raw) as { stems?: unknown };
      if (!parsed?.stems || typeof parsed.stems !== "object") return null;
      return stemEnergyFromPeaks(
        parsed.stems as Partial<Record<StemKind, number[]>>,
      );
    } catch (error) {
      console.warn(
        "[stem-energy]",
        key,
        error instanceof Error ? error.message : error,
      );
      return null;
    }
  }
  async detail(id: string, userId: string): Promise<SongDetail> {
    // A single transaction keeps summary/results coherent while callbacks complete.
    return this.db.transaction(async (tx) => {
      const song = await this.ownedSong(id, userId, tx, true);
      const [project] = await tx
        .select()
        .from(projects)
        .where(eq(projects.songId, id));
      const [success] = await tx
        .select()
        .from(separations)
        .where(and(eq(separations.songId, id), eq(separations.status, "done")))
        .orderBy(desc(separations.createdAt), desc(separations.id))
        .limit(1);
      let files: SongDetail["files"] = null;
      if (success?.result) {
        const prefix = `separations/${id}/${success.id}`;
        files = {
          peaks: this.deps.storage.presignGet(`${prefix}/peaks.json`),
          stems: {},
        };
        for (const kind of success.result.stems) {
          const keys = outputKeys(prefix, kind);
          files.stems[kind] = {
            stream: this.deps.storage.presignGet(keys.stream),
            flac: this.deps.storage.presignGet(keys.flac),
          };
        }
      }
      return {
        song: await this.summary(song, tx),
        project: project?.state ?? defaultProject(),
        analysis: success?.analysis ?? null,
        analysisPending: !!success?.analysisPendingSince,
        result: success?.result ?? null,
        files,
        // The upload itself, playable while the stems are being made.
        original: HAS_SOURCE.has(song.status)
          ? {
              url: this.deps.storage.presignGet(song.inputKey),
              mime: song.mime,
            }
          : null,
      };
    });
  }
  async updateSong(
    id: string,
    userId: string,
    input: { title?: string; artist?: string },
  ) {
    return this.db.transaction(async (tx) => {
      const song = await this.ownedSong(id, userId, tx, true);
      const changed = Object.keys(input).length
        ? (
            await tx
              .update(songs)
              .set({ ...input, lyrics: null, lyricsFetchedAt: null })
              .where(eq(songs.id, id))
              .returning()
          )[0]!
        : song;
      return { song: this.announce(userId, await this.summary(changed, tx)) };
    });
  }
  async updateProject(
    id: string,
    userId: string,
    patch: Partial<ProjectState>,
  ) {
    await this.db.transaction(async (tx) => {
      await this.ownedSong(id, userId, tx, true);
      const [old] = await tx
        .select()
        .from(projects)
        .where(eq(projects.songId, id));
      const state = { ...(old?.state ?? defaultProject()), ...patch };
      if (patch.mixer) state.mixer = { ...old?.state.mixer, ...patch.mixer };
      await tx
        .insert(projects)
        .values({ songId: id, state })
        .onConflictDoUpdate({
          target: projects.songId,
          set: { state, updatedAt: new Date(this.now) },
        });
    });
    return { ok: true as const };
  }
  async deleteSong(id: string, userId: string) {
    await this.db.transaction(async (tx) => {
      const song = await this.ownedSong(id, userId, tx, true, true);
      const jobs = await tx
        .select()
        .from(separations)
        .where(
          and(
            eq(separations.songId, id),
            inArray(separations.status, ["queued", "running"]),
          ),
        )
        .for("update");
      for (const sep of jobs) {
        await tx
          .update(separations)
          .set({
            status: "error",
            message: "Song deleted",
            updatedAt: new Date(this.now),
          })
          .where(eq(separations.id, sep.id));
        await this.refund(tx, sep, song.userId);
      }
      await tx
        .update(songs)
        .set({ deletedAt: new Date(this.now) })
        .where(eq(songs.id, id));
    });
    // Repeat DELETE can retry cleanup after an object-store failure.
    await this.deps.storage.deletePrefix(`uploads/${userId}/${id}/`);
    await this.deps.storage.deletePrefix(`separations/${id}/`);
    return { ok: true as const };
  }
  async lyrics(id: string, userId: string): Promise<Lyrics | null> {
    const song = await this.ownedSong(id, userId);
    if (song.lyricsFetchedAt) return song.lyrics;
    // Untagged uploads usually carry the filename as title: "Artist - Title".
    let title = song.title;
    let artist = song.artist ?? "";
    const split = !artist ? /^(.+?)\s+[-–—]\s+(.+)$/.exec(title) : null;
    if (split) [artist, title] = [split[1]!, split[2]!];
    const params = new URLSearchParams({ track_name: title });
    if (artist) params.set("artist_name", artist);
    else params.set("q", title);
    if (song.durationSec != null)
      params.set("duration", String(Math.round(song.durationSec)));
    const request = this.deps.fetch ?? fetch;
    const get = async (path: string) =>
      request(`https://lrclib.net/api/${path}`, {
        headers: {
          "User-Agent": "Timbrel Studio (https://studio.timbrel.de)",
        },
        signal: AbortSignal.timeout(10_000),
      });
    // /get needs an artist; without one go straight to /search.
    let response = artist
      ? await get(`get?${params}`)
      : new Response(null, { status: 404 });
    type Track = {
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
      duration?: number;
    };
    let track: Track | undefined;
    if (response.ok) track = (await response.json()) as Track;
    else if (response.status !== 404 && response.status !== 400)
      fail(502, "lyrics_unavailable");
    if (!track?.syncedLyrics && !track?.plainLyrics) {
      params.delete("duration");
      response = await get(`search?${params}`);
      if (!response.ok) fail(502, "lyrics_unavailable");
      const matches = (await response.json()) as Track[];
      matches.sort(
        (a, b) =>
          Math.abs((a.duration ?? 0) - (song.durationSec ?? 0)) -
          Math.abs((b.duration ?? 0) - (song.durationSec ?? 0)),
      );
      track = matches.find((item) => item.syncedLyrics || item.plainLyrics);
    }
    const lyrics: Lyrics | null = track?.syncedLyrics
      ? { lines: parseLrc(track.syncedLyrics), synced: true, source: "LRCLIB" }
      : track?.plainLyrics
        ? {
            lines: track.plainLyrics
              .split(/\r?\n/)
              .map((text) => ({ timeSec: 0, text })),
            synced: false,
            source: "LRCLIB",
          }
        : null;
    // Avoid caching lyrics under a title/artist that changed during the lookup.
    await this.db
      .update(songs)
      .set({ lyrics, lyricsFetchedAt: new Date(this.now) })
      .where(
        and(
          eq(songs.id, id),
          eq(songs.title, song.title),
          song.artist === null
            ? isNull(songs.artist)
            : eq(songs.artist, song.artist),
        ),
      );
    return lyrics;
  }
  /**
   * A job that no GPU has picked up (still `queued`, no progress callback)
   * after STALL_MS is cancelled and resubmitted to another Modal workspace.
   * Only in the first REQUEUE_WINDOW_MS; after that the sweeper's timeout
   * handles it. The row lock makes a progress callback that races this either
   * land first (status running: skip) or wait until the new call id is saved.
   */
  async requeueStalled() {
    const requeue = this.deps.modal.requeue?.bind(this.deps.modal);
    if (!requeue) return;
    const stalled = await this.db
      .select({ id: separations.id })
      .from(separations)
      .where(
        and(
          eq(separations.status, "queued"),
          isNotNull(separations.modalCallId),
          lt(separations.updatedAt, new Date(this.now - STALL_MS)),
          gt(separations.createdAt, new Date(this.now - REQUEUE_WINDOW_MS)),
        ),
      );
    for (const { id } of stalled) {
      let failed = false;
      try {
        await this.db.transaction(async (tx) => {
          const [initial] = await tx
            .select({ songId: separations.songId })
            .from(separations)
            .where(eq(separations.id, id));
          if (!initial) return;
          // Same lock order as start/callback: song, then separation.
          const [song] = await tx
            .select()
            .from(songs)
            .where(eq(songs.id, initial.songId))
            .for("update");
          const [sep] = await tx
            .select()
            .from(separations)
            .where(eq(separations.id, id))
            .for("update");
          if (!song || !sep || sep.status !== "queued" || !sep.modalCallId)
            return;
          let moved: { callId: string } | null;
          try {
            moved = await requeue(
              {
                separationId: sep.id,
                inputKey: song.inputKey,
                stems: sep.stems,
                outputPrefix: `separations/${song.id}/${sep.id}`,
                callbackUrl: `${this.deps.publicUrl}/api/internal/modal/${sep.id}`,
              },
              sep.modalCallId,
            );
          } catch (error) {
            // The old call was cancelled but nothing accepted the new one.
            console.error("[requeue]", id, error);
            failed = true;
            return;
          }
          if (!moved) return;
          await tx
            .update(separations)
            .set({ modalCallId: moved.callId, updatedAt: new Date(this.now) })
            .where(eq(separations.id, id));
        });
      } catch (error) {
        console.error("[requeue]", id, error);
      }
      if (failed)
        await this.callback(id, {
          type: "error",
          message: "Could not start separation. Nothing was used.",
        });
    }
  }
  /**
   * Stops waiting for analysis callbacks that never came: the split keeps
   * whatever analysis its `done` carried (often bpm and beats).
   */
  async expireAnalysis() {
    const expired = await this.db
      .update(separations)
      .set({ analysisPendingSince: null })
      .where(
        lt(
          separations.analysisPendingSince,
          new Date(this.now - ANALYSIS_TIMEOUT_MS),
        ),
      )
      .returning({ id: separations.id, songId: separations.songId });
    for (const { id, songId } of expired) {
      console.warn("[sweeper] analysis never arrived", id);
      await this.publishSong(songId, true);
    }
  }
  /** Jobs whose hand-over to Modal died with an earlier API process. */
  private async failLostSubmissions() {
    const lost = await this.db
      .select({ id: separations.id })
      .from(separations)
      .where(
        and(
          eq(separations.status, "queued"),
          isNull(separations.modalCallId),
          lt(separations.createdAt, new Date(this.now - LOST_SUBMISSION_MS)),
        ),
      );
    for (const { id } of lost) {
      if (submissions.has(id)) continue;
      try {
        await this.callback(id, {
          type: "error",
          message: "Could not start separation. Nothing was used.",
        });
      } catch (error) {
        console.error("[sweeper] lost submission", id, error);
      }
    }
  }
  async sweep() {
    try {
      await this.expireAnalysis();
    } catch (error) {
      console.error("[sweeper] analysis timeout", error);
    }
    await this.failLostSubmissions();
    const stale = await this.db
      .select()
      .from(separations)
      .where(
        and(
          inArray(separations.status, ["queued", "running"]),
          lt(separations.createdAt, new Date(this.now - 20 * 60_000)),
        ),
      );
    for (const sep of stale) {
      try {
        let status: string = "unknown";
        if (sep.modalCallId) {
          try {
            status = (await this.deps.modal.poll(sep.modalCallId)).status;
          } catch {
            status = "unknown";
          }
        }
        if (
          status === "error" ||
          status === "unknown" ||
          this.now - sep.createdAt.getTime() > 30 * 60_000
        )
          await this.callback(sep.id, {
            type: "error",
            message: "Separation timed out. It doesn’t count toward your plan.",
          });
      } catch (error) {
        console.error("[sweeper]", sep.id, error);
      }
    }
  }
}
export function startSweeper(service: StudioService) {
  let busy = false,
    tick = 0;
  // Stalled jobs are checked every 15 s; timeouts once a minute.
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await service.requeueStalled();
      if (tick++ % 4 === 0) await service.sweep();
    } catch (error) {
      console.error("[sweeper]", error);
    } finally {
      busy = false;
    }
  }, 15_000);
  timer.unref();
  return () => clearInterval(timer);
}
