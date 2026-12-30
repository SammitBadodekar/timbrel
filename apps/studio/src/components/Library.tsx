import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { parseBlob } from "music-metadata";
import { ArrowDownUp, ChevronDown, Search, Trash2 } from "lucide-react";
import { MAX_SONG_SECONDS, MAX_UPLOAD_BYTES } from "@core/web";
import type { StemKind } from "@core/stems";
import type { ArtworkType, NewSong, PlanState, SongSummary } from "../lib/api-types";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { feedbackSound } from "../lib/feedback";
import { allowanceError, api, ApiError, uploadArtwork, uploadFile } from "../lib/api";
import { meQuery, songsQuery, queryClient } from "../lib/queries";
import { openPaywall, PaywallError, isPaywallError } from "../lib/billing";
import { assignFamilies } from "./covers/generate";
import { artworkOf } from "./covers/SongCover";
import SeparationPanel from "./SeparationPanel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { JobCard, coverTransitionName } from "./library/JobCard";
import { FilterTabs } from "./library/FilterTabs";
import { SongCard } from "./library/SongCard";
import { AddSongRow, DropZone, LinkField } from "./library/DropTile";
import { SheetHandle } from "./library/SheetHandle";
import { ReadyToast, type ToastData } from "./library/Toast";
import {
  LinkImportDialog,
  looksLikeSpotifyLink,
  looksLikeUrl,
} from "./library/LinkImport";
import { useFlip } from "./library/useFlip";
import "../assets/screens/library.css";

type Filter = "all" | "ready" | "progress" | "unseparated" | "failed";
type Sort = "recent" | "title" | "artist";
const SORTS: Record<Sort, string> = {
  recent: "Recently added",
  title: "Title",
  artist: "Artist",
};
const MIME: Record<string, string> = {
  wav: "audio/wav",
  mp3: "audio/mpeg",
  flac: "audio/flac",
  m4a: "audio/mp4",
  aiff: "audio/aiff",
  aif: "audio/aiff",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  webm: "audio/webm",
  aac: "audio/aac",
};
/** Embedded cover art the API accepts (≤ 2 MB, JPEG/PNG/WebP). */
function artworkType(format: string): ArtworkType | null {
  if (/png/i.test(format)) return "image/png";
  if (/webp/i.test(format)) return "image/webp";
  if (/jpe?g/i.test(format)) return "image/jpeg";
  return null;
}
const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const isMac =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/.test(navigator.platform);

function inViewport(el: Element) {
  const r = el.getBoundingClientRect();
  return r.bottom > 0 && r.top < window.innerHeight && r.height > 0;
}

export default function Library() {
  const { data, isPending, error } = useQuery(songsQuery),
    { data: me } = useQuery(meQuery);
  const navigate = useNavigate(),
    router = useRouter();
  /** The original plays in the mixer while its stems are being made. */
  const openMixer = (songId: string) =>
    void navigate({ to: "/songs/$songId", params: { songId } });
  const input = useRef<HTMLInputElement>(null),
    searchInput = useRef<HTMLInputElement>(null),
    grid = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<File | null>(null),
    [metadata, setMetadata] = useState<NewSong | null>(null),
    // Set when the picker is choosing stems for a song that is already uploaded.
    [target, setTarget] = useState<SongSummary | null>(null);
  const [failure, setFailure] = useState(""),
    [reading, setReading] = useState(false),
    [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState<Record<string, number>>({}),
    [deleting, setDeleting] = useState<SongSummary | null>(null),
    [deleteBusy, setDeleteBusy] = useState(false),
    [retrying, setRetrying] = useState<string | null>(null),
    [cancelling, setCancelling] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all"),
    [sort, setSort] = useState<Sort>("recent"),
    [query, setQuery] = useState("");
  const [landed, setLanded] = useState<Record<string, SongSummary>>({}),
    [toast, setToast] = useState<ToastData | null>(null);
  const [linkOpen, setLinkOpen] = useState(false),
    [importing, setImporting] = useState(false);
  // Embedded cover art from the picked file, uploaded with the song.
  const artwork = useRef<Blob | null>(null),
    uploadAbort = useRef<AbortController | null>(null),
    cancelled = useRef(new Set<string>());
  const linkImport = !!me?.features?.linkImport;
  const openLinkImport = () => {
    setToast(null);
    setLinkOpen(true);
  };
  const pickedSeq = useRef(0),
    pendingSongId = useRef<string | null>(null);
  const dismissToast = useCallback(() => setToast(null), []);

  // ---- Upload + separation (unchanged data flow) -------------------------
  async function pick(selected?: File) {
    if (!selected) return;
    const seq = ++pickedSeq.current;
    setFailure("");
    setReading(true);
    try {
      if (selected.size > MAX_UPLOAD_BYTES)
        throw new Error("Choose an audio file smaller than 100 MB.");
      if (
        !selected.type.startsWith("audio/") &&
        !/\.(wav|mp3|flac|ogg|m4a|aac|aiff|aif|opus|webm)$/i.test(selected.name)
      )
        throw new Error(
          "Choose an audio file: WAV, MP3, FLAC, M4A, Ogg or AIFF.",
        );
      const tags = await parseBlob(selected, { duration: true });
      if (
        !tags.format.codec ||
        !tags.format.numberOfChannels ||
        !tags.format.sampleRate
      )
        throw new Error("This file does not contain playable audio.");
      let duration = tags.format.duration;
      if (!duration) {
        const ctx = new AudioContext();
        try {
          duration = (await ctx.decodeAudioData(await selected.arrayBuffer()))
            .duration;
        } finally {
          await ctx.close();
        }
      }
      if (!duration || !Number.isFinite(duration))
        throw new Error(
          "We couldn’t read this song’s duration. Try WAV or MP3.",
        );
      if (duration > MAX_SONG_SECONDS)
        throw new Error("Choose a song under 10 minutes.");
      if (seq !== pickedSeq.current) return;
      const picture = tags.common.picture?.[0];
      const type = picture ? artworkType(picture.format) : null;
      artwork.current =
        picture && type && picture.data.length <= 2 * 1024 * 1024
          ? new Blob([new Uint8Array(picture.data)], { type })
          : null;
      pendingSongId.current = null;
      setTarget(null);
      setMetadata({
        title: tags.common.title || selected.name.replace(/\.[^.]+$/, ""),
        artist: tags.common.artist,
        filename: selected.name,
        mime:
          selected.type ||
          MIME[selected.name.split(".").pop()!.toLowerCase()] ||
          "application/octet-stream",
        size: selected.size,
        durationSec: duration,
        ...(artwork.current
          ? {
              artwork: {
                contentType: artwork.current.type as ArtworkType,
                bytes: artwork.current.size,
              },
            }
          : {}),
      });
      setFile(selected);
      // The mixer's code loads while stems are being chosen, so its page opens
      // at once and the download doesn't compete with the upload.
      void router
        .loadRouteChunk(router.routesById["/_authenticated/songs/$songId"])
        ?.catch(() => {});
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      if (seq === pickedSeq.current) setReading(false);
    }
  }

  function setPlan(next: PlanState) {
    queryClient.setQueryData(meQuery.queryKey, (old) =>
      old ? { ...old, plan: next } : old,
    );
  }

  /**
   * Starts a split; a 402 opens the paywall over the picker with this song
   * and selection pending (they resume after checkout).
   */
  async function startSplit(song: { id: string; title: string }, stems: StemKind[]) {
    try {
      const r = await api.separate(song.id, stems);
      setPlan(r.plan);
    } catch (e) {
      const reason = allowanceError(e);
      if (!reason) throw e;
      openPaywall({
        origin: "separate",
        reason,
        pending: { songId: song.id, title: song.title, stems },
      });
      void queryClient.invalidateQueries({ queryKey: ["me"] });
      throw new PaywallError(reason);
    }
  }

  async function separate(stems: StemKind[]) {
    if (target) {
      // Existing upload ("Not separated"): no file to send, just start the job.
      await startSplit(target, stems);
      openMixer(target.id);
      void queryClient.invalidateQueries({ queryKey: ["songs"] });
      return;
    }
    if (!metadata || !file) return;
    const created = pendingSongId.current
      ? { song: (await api.song(pendingSongId.current)).song, upload: null }
      : await api.createSong(metadata);
    if (
      created.song.status === "processing" ||
      created.song.status === "ready"
    ) {
      // Recover a lost separation response without submitting a second debit.
      pendingSongId.current = null;
      await queryClient.invalidateQueries({ queryKey: ["songs"] });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      openMixer(created.song.id);
      return;
    }
    pendingSongId.current = created.song.id;
    const id = created.song.id;
    queryClient.setQueryData(
      songsQuery.queryKey,
      (old: { songs: SongSummary[] } | undefined) => ({
        songs: [created.song, ...(old?.songs.filter((s) => s.id !== id) || [])],
      }),
    );
    try {
      if (created.upload) {
        setUploads((previous) => ({ ...previous, [id]: 0 }));
        const abort = new AbortController();
        uploadAbort.current = abort;
        await uploadFile(
          created.upload,
          file,
          (p) => setUploads((previous) => ({ ...previous, [id]: p })),
          abort.signal,
        );
        // Artwork goes up before /uploaded, which validates it.
        const art = artwork.current;
        if (art && "artworkUploadUrl" in created && created.artworkUploadUrl)
          await uploadArtwork(id, created.artworkUploadUrl, art).catch(() => {});
        await api.uploaded(id);
      } else if (created.song.status === "awaiting_upload") {
        // A failed PUT requires a fresh signed URL. Remove the unfinished row,
        // then recreate from the same file; no credits have been spent yet.
        await api.deleteSong(id);
        pendingSongId.current = null;
        await separate(stems);
        return;
      }
      await startSplit(created.song, stems);
      pendingSongId.current = null;
      openMixer(id);
      void queryClient.invalidateQueries({ queryKey: ["songs"] });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        // Cancelled while uploading: nothing was used; drop the row.
        pendingSongId.current = null;
        await api.deleteSong(id).catch(() => {});
        await queryClient.invalidateQueries({ queryKey: ["songs"] });
        return;
      }
      if (isPaywallError(e)) void queryClient.invalidateQueries({ queryKey: ["songs"] });
      throw e;
    } finally {
      uploadAbort.current = null;
      setUploads((previous) => {
        const next = { ...previous };
        delete next[id];
        return next;
      });
    }
  }

  function chooseStems(song: SongSummary) {
    setFailure("");
    setTarget(song);
    setMetadata({
      title: song.title,
      artist: song.artist || undefined,
      filename: song.title,
      mime: "",
      size: 0,
      durationSec: song.durationSec || 0,
    });
    // The picker opens on a non-null file; an uploaded song has no local file.
    setFile(new File([], song.title));
  }

  async function retry(song: SongSummary) {
    if (!song.job?.stems.length) return chooseStems(song);
    setFailure("");
    setRetrying(song.id);
    try {
      await startSplit(song, song.job.stems);
      await queryClient.invalidateQueries({ queryKey: ["songs"] });
    } catch (e) {
      if (!isPaywallError(e)) setFailure((e as Error).message);
    } finally {
      setRetrying(null);
    }
  }

  // ---- Import from a Spotify link ----------------------------------------
  async function importLink(url: string) {
    const { song } = await api.importSong(url);
    queryClient.setQueryData(
      songsQuery.queryKey,
      (old: { songs: SongSummary[] } | undefined) => ({
        songs: [song, ...(old?.songs.filter((s) => s.id !== song.id) || [])],
      }),
    );
    setFilter((f) => (f === "all" || f === "progress" ? f : "all"));
    void queryClient.invalidateQueries({ queryKey: ["songs"] });
  }

  async function retryImport(song: SongSummary) {
    setFailure("");
    setRetrying(song.id);
    try {
      await api.retryImport(song.id);
      queryClient.removeQueries({ queryKey: ["song", song.id] });
      setLanded((prev) => {
        const next = { ...prev };
        delete next[song.id];
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: ["songs"] });
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setRetrying(null);
    }
  }

  /** Cancel from the job strip: nothing is used for a cancelled split. */
  async function cancelJob(song: SongSummary) {
    if (uploads[song.id] !== undefined) {
      uploadAbort.current?.abort();
      return;
    }
    setFailure("");
    setCancelling(song.id);
    try {
      if (song.status === "importing") await api.deleteSong(song.id);
      else await api.cancelSeparation(song.id);
      cancelled.current.add(song.id);
      queryClient.removeQueries({ queryKey: ["song", song.id] });
      await queryClient.invalidateQueries({ queryKey: ["songs"] });
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    } catch (e) {
      setFailure(
        e instanceof ApiError && e.status === 404
          ? "This split can’t be cancelled right now."
          : (e as Error).message,
      );
    } finally {
      setCancelling(null);
    }
  }

  async function remove() {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.deleteSong(deleting.id);
      feedbackSound("delete");
      queryClient.removeQueries({ queryKey: ["song", deleting.id] });
      await queryClient.invalidateQueries({ queryKey: ["songs"] });
      setDeleting(null);
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setDeleteBusy(false);
    }
  }

  // ---- A job finished: fly its cover into the grid slot -------------------
  const settle = useCallback((song: SongSummary) => {
    if (cancelled.current.has(song.id)) {
      cancelled.current.delete(song.id);
      void queryClient.invalidateQueries({ queryKey: ["songs"] });
      return;
    }
    if (song.status === "uploaded" || song.status === "import_failed") {
      // A link import landed: no cover flight, just the grid card (+ toast).
      // Drop its polled detail so a later separation starts from fresh data.
      queryClient.removeQueries({ queryKey: ["song", song.id] });
      setLanded((prev) => ({ ...prev, [song.id]: song }));
      if (song.status === "uploaded") {
        feedbackSound("complete");
        setToast({
          key: Date.now(),
          songId: song.id,
          title: song.title,
          action: { label: "Choose stems", run: () => chooseStems(song) },
        });
      }
      void queryClient.invalidateQueries({ queryKey: ["songs"] });
      return;
    }
    const apply = () =>
      flushSync(() => setLanded((prev) => ({ ...prev, [song.id]: song })));
    const ready = song.status === "ready";
    if (ready) feedbackSound("complete");
    const slot = () =>
      document.querySelector<HTMLElement>(
        `.lib-grid [data-song-id="${CSS.escape(song.id)}"] .lib-cover-art`,
      );
    const offscreen = () => {
      const el = slot();
      return !el || !inViewport(el);
    };
    const announce = () =>
      setToast({ key: Date.now(), songId: song.id, title: song.title });
    if (ready && document.startViewTransition && !reducedMotion()) {
      let hidden: HTMLElement | null = null;
      const transition = document.startViewTransition(() => {
        apply();
        if (offscreen()) {
          // No flight to an invisible slot: the job cover just fades out.
          hidden = slot();
          if (hidden) hidden.style.viewTransitionName = "none";
          announce();
        }
      });
      // A skipped transition rejects; the DOM update has still been applied.
      transition.ready.catch(() => {});
      void transition.finished
        .catch(() => {})
        .finally(() => {
          if (hidden)
            hidden.style.viewTransitionName = coverTransitionName(song.id);
        });
    } else {
      apply();
      if (ready && offscreen()) announce();
    }
    void queryClient.invalidateQueries({ queryKey: ["songs"] });
    void queryClient.invalidateQueries({ queryKey: ["me"] });
  }, []);

  // ---- Page-wide drag and drop -------------------------------------------
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) =>
      !!e.dataTransfer && [...e.dataTransfer.types].includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      void pick(e.dataTransfer!.files[0]);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
    // pick only reads refs/setters; binding once is enough.
  }, []);

  // ---- Paste a Spotify link anywhere on the page ----------------------------
  const pasteImport = useRef<(text: string) => void>(() => {});
  pasteImport.current = (text: string) => {
    if (!linkImport || importing) return;
    if (looksLikeSpotifyLink(text)) {
      setFailure("");
      setImporting(true);
      importLink(text)
        .catch((e) => setFailure((e as Error).message))
        .finally(() => setImporting(false));
    } else if (looksLikeUrl(text)) {
      setFailure("Paste a Spotify song link.");
    }
  };
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      // Typing contexts and open dialogs keep normal paste behaviour.
      if (
        target?.closest(
          "input, textarea, select, [contenteditable=''], [contenteditable=true], [role=dialog]",
        )
      )
        return;
      const text = e.clipboardData?.getData("text/plain")?.trim();
      if (!text || text.length > 2048) return;
      if (looksLikeSpotifyLink(text) || looksLikeUrl(text)) {
        e.preventDefault();
        pasteImport.current(text);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  // ---- ⌘K focuses search ---------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInput.current?.focus();
        searchInput.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---- Derived lists -------------------------------------------------------
  const songs = useMemo(
    () =>
      (data?.songs || []).map((s) =>
        landed[s.id] && (s.status === "processing" || s.status === "importing")
          ? landed[s.id]!
          : s,
      ),
    [data, landed],
  );
  const inFlight = (s: SongSummary) =>
    s.status === "processing" ||
    s.status === "importing" ||
    uploads[s.id] !== undefined;
  const isFailed = (s: SongSummary) =>
    s.status === "failed" || s.status === "import_failed";
  const jobs = songs.filter(inFlight);
  const settledSongs = songs.filter((s) => !inFlight(s));
  const counts = {
    ready: settledSongs.filter((s) => s.status === "ready").length,
    progress: jobs.length,
    unseparated: settledSongs.filter(
      (s) => s.status === "uploaded" || s.status === "awaiting_upload",
    ).length,
    failed: settledSongs.filter(isFailed).length,
  };
  const needle = query.trim().toLowerCase();
  const visible = settledSongs
    .filter((s) =>
      filter === "all" || filter === "progress"
        ? filter === "all"
        : filter === "ready"
          ? s.status === "ready"
          : filter === "failed"
            ? isFailed(s)
            : s.status === "uploaded" || s.status === "awaiting_upload",
    )
    .filter(
      (s) =>
        !needle ||
        s.title.toLowerCase().includes(needle) ||
        (s.artist || "").toLowerCase().includes(needle),
    )
    .sort((a, b) =>
      sort === "title"
        ? a.title.localeCompare(b.title)
        : sort === "artist"
          ? (a.artist || "￿").localeCompare(b.artist || "￿")
          : b.createdAt.localeCompare(a.createdAt),
    );
  useFlip(grid, `${filter}|${sort}|${needle}`);

  const empty = !isPending && !error && songs.length === 0;
  // Cover families follow the canonical list order (newest first), so a
  // filter or sort never changes a song's cover.
  const families = useMemo(
    () =>
      assignFamilies(
        [...(data?.songs || [])]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((s) => ({
            id: s.id,
            generated: s.status === "ready" && !artworkOf(s),
          })),
      ),
    [data],
  );
  const total = songs.length;

  return (
    <section className="page lib-page" aria-labelledby="library-title">
      <header className="lib-header">
        <div className="lib-heading">
          <h1 id="library-title">Library</h1>
          {total > 0 && (
            <span className="lib-count">
              {total} {total === 1 ? "song" : "songs"}
            </span>
          )}
        </div>
        <div className="lib-header-actions">
          <label className="lib-search">
            <Search size={15} aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              placeholder="Search"
              aria-label="Search songs"
              aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setQuery("");
                  e.currentTarget.blur();
                }
              }}
            />
            <kbd aria-hidden="true">{isMac ? "⌘K" : "Ctrl K"}</kbd>
          </label>
        </div>
      </header>
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept="audio/*,.flac,.wav,.mp3,.m4a,.aiff,.ogg,.opus"
        aria-label="Upload audio file"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {failure && (
        <p className="lib-alert" role="alert">
          {failure}
        </p>
      )}

      {!isPending && !error && !empty && (
        <div className="lib-addband" data-link={linkImport || undefined}>
          <DropZone
            dragging={dragging}
            reading={reading}
            onBrowse={() => input.current?.click()}
          />
          {linkImport && <LinkField onImport={importLink} />}
        </div>
      )}
      {!isPending && !error && (
        // Phone only (CSS): no drag and drop there, so the drop tile and the
        // header button collapse into one always-present row.
        <AddSongRow
          reading={reading}
          onBrowse={() => input.current?.click()}
          onPasteLink={linkImport ? openLinkImport : undefined}
        />
      )}
      <JobCard
        songs={jobs}
        uploads={uploads}
        cancelling={cancelling}
        onSettled={settle}
        onCancel={(s) => void cancelJob(s)}
      />

      {isPending ? (
        <div className="lib-grid" aria-busy="true" aria-label="Loading songs">
          {Array.from({ length: 8 }, (_, i) => (
            <div
              className="lib-skel"
              key={i}
              style={{ "--i": i } as React.CSSProperties}
            >
              <span />
              <i />
              <i />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="lib-empty">
          <p role="alert">{error.message}</p>
          <button
            type="button"
            className="lib-btn lib-btn-secondary"
            onClick={() =>
              void queryClient.invalidateQueries({ queryKey: ["songs"] })
            }
          >
            Try again
          </button>
        </div>
      ) : empty ? (
        <div className="lib-first">
          <div className="lib-addband" data-link={linkImport || undefined}>
            <DropZone
              large
              dragging={dragging}
              reading={reading}
              onBrowse={() => input.current?.click()}
            />
            {linkImport && <LinkField onImport={importLink} />}
          </div>
          <p className="lib-first-copy">Add a song to hear what’s inside it.</p>
        </div>
      ) : (
        <>
          <div className="lib-toolbar">
            <FilterTabs<Filter>
              label="Filter songs"
              value={filter}
              onChange={setFilter}
              tabs={[
                { id: "all", label: "All", count: total },
                { id: "ready", label: "Ready", count: counts.ready },
                {
                  id: "progress",
                  label: "In progress",
                  count: counts.progress,
                },
                {
                  id: "unseparated",
                  label: "Not separated",
                  count: counts.unseparated,
                },
                { id: "failed", label: "Failed", count: counts.failed },
              ]}
            />
            <DropdownMenu>
              <DropdownMenuTrigger
                className="lib-sort"
                aria-label={`Sort: ${SORTS[sort]}`}
              >
                <ArrowDownUp
                  size={16}
                  className="lib-sort-icon"
                  aria-hidden="true"
                />
                <span className="lib-sort-label">{SORTS[sort]}</span>
                <ChevronDown size={14} className="lib-sort-chevron" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="lib-menu">
                <DropdownMenuRadioGroup
                  value={sort}
                  onValueChange={(v) => setSort(v as Sort)}
                >
                  {(Object.keys(SORTS) as Sort[]).map((s) => (
                    <DropdownMenuRadioItem key={s} value={s}>
                      {SORTS[s]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="lib-grid" ref={grid} data-first-reveal>
            {visible.map((song, i) => (
              <div data-flip={song.id} className="lib-grid-item" key={song.id}>
                <SongCard
                  song={song}
                  index={i}
                  family={families.get(song.id)}
                  reveal={landed[song.id]?.status === "ready"}
                  busy={retrying === song.id}
                  onDelete={setDeleting}
                  onChooseStems={chooseStems}
                  onRetry={(s) => void retry(s)}
                  onRetryImport={
                    linkImport ? (s) => void retryImport(s) : undefined
                  }
                />
              </div>
            ))}
            {!visible.length && (
              <p className="lib-grid-note">
                {filter === "progress"
                  ? "Songs land here when their stems are ready."
                  : needle
                    ? `Nothing matches “${query.trim()}”.`
                    : "Nothing here yet."}
              </p>
            )}
          </div>
        </>
      )}
      {dragging &&
        createPortal(
          <div className="lib-drop-veil" aria-hidden="true" />,
          document.body,
        )}

      <SeparationPanel
        file={file}
        metadata={metadata}
        onClose={() => {
          setFile(null);
          setMetadata(null);
          setTarget(null);
        }}
        onSeparate={separate}
      />
      <Dialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open && !deleteBusy) setDeleting(null);
        }}
      >
        <DialogContent className="tb-dialog tb-delete">
          <SheetHandle
            onDismiss={() => {
              if (!deleteBusy) setDeleting(null);
            }}
          />
          <DialogHeader>
            <span className="tb-dialog-icon">
              <Trash2 size={18} />
            </span>
            <DialogTitle>Delete “{deleting?.title}”?</DialogTitle>
            <DialogDescription>
              This removes the song, its stems and your saved mix. It can’t be
              undone.
            </DialogDescription>
          </DialogHeader>
          <div className="tb-dialog-actions">
            <button
              type="button"
              className="lib-btn lib-btn-secondary"
              disabled={deleteBusy}
              onClick={() => setDeleting(null)}
            >
              Keep song
            </button>
            <button
              type="button"
              className="lib-btn lib-btn-primary"
              disabled={deleteBusy}
              onClick={() => void remove()}
            >
              {deleteBusy ? "Deleting…" : "Delete song"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
      <LinkImportDialog
        open={linkOpen}
        onOpenChange={setLinkOpen}
        onImport={importLink}
      />
      <ReadyToast toast={toast} onDismiss={dismissToast} />
    </section>
  );
}
