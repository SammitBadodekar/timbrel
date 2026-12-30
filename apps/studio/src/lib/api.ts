import type { Lyrics } from "@core/lyrics";
import type {
  CheckoutRequest,
  Me,
  NewSong,
  ProjectState,
  SeparateResponse,
  SongDetail,
  SongSummary,
  StemKind,
  UploadResponse,
} from "./api-types";
import { ApiError } from "./errors";
import { mock } from "./mock";
import { track } from "./analytics";
import { forgetSong } from "./stemCache";
export { ApiError, allowanceError } from "./errors";
export const MOCK = import.meta.env.VITE_MOCK === "1";
declare global {
  interface Window {
    /** `/me`, asked for by the HTML before this code loaded (vite.config.ts). */
    __me?: Promise<Response | undefined>;
  }
}
/** The HTML's early `/me` answer, once; undefined if there is none. */
function earlyMe() {
  const early = window.__me;
  window.__me = undefined;
  return early;
}
async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
  early?: Promise<Response | undefined>,
): Promise<T> {
  const response = (await early) ?? await fetch(`/api${path}`, {
    method,
    credentials: "same-origin",
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(
      response.status,
      data.message || data.error || `Request failed (${response.status}).`,
      data,
    );
  }
  return response.json();
}
const song = (id: string) => `/songs/${encodeURIComponent(id)}`;
const real = {
  me: () => request<Me>("/me", "GET", undefined, earlyMe()),
  songs: () => request<{ songs: SongSummary[] }>("/songs"),
  song: (id: string) => request<SongDetail>(song(id)),
  createSong: (input: NewSong) =>
    request<UploadResponse>("/songs", "POST", input),
  importSong: (url: string) =>
    request<{ song: SongSummary }>("/songs/import", "POST", { url }),
  retryImport: (id: string) =>
    request<{ song: SongSummary }>(`${song(id)}/import/retry`, "POST"),
  uploaded: (id: string) =>
    request<{ song: SongSummary }>(`${song(id)}/uploaded`, "POST"),
  /** 402 `{error:"plan_required"|"allowance_exhausted"}` when not allowed. */
  separate: (id: string, stems: StemKind[]) =>
    request<SeparateResponse>(`${song(id)}/separations`, "POST", { stems }),
  /**
   * Cancels a queued or running separation (it then doesn't count).
   * Not in agent A's API yet: a 404 surfaces as "can't cancel now".
   */
  cancelSeparation: (id: string) =>
    request<SeparateResponse>(`${song(id)}/separations/cancel`, "POST"),
  patchProject: (id: string, patch: Partial<ProjectState>) =>
    request<{ ok: true }>(`${song(id)}/project`, "PATCH", patch),
  patchSong: (id: string, patch: { title?: string; artist?: string }) =>
    request<{ song: SongSummary }>(song(id), "PATCH", patch),
  deleteSong: (id: string) => request<{ ok: true }>(song(id), "DELETE"),
  lyrics: (id: string) => request<Lyrics | null>(`${song(id)}/lyrics`),
  /** Dodo subscription checkout; returns to `/billing/return?status=…`. */
  checkout: (input: CheckoutRequest) =>
    request<{ url: string }>("/billing/checkout", "POST", input),
  /** Dodo customer portal (cancel, update payment); 404 `no_subscription`. */
  portal: () => request<{ url: string }>("/billing/portal", "POST"),
};
/** Records the user actions behind these calls (lib/analytics.ts). */
async function tracked<T>(
  call: Promise<T>,
  onFail?: (error: unknown) => void,
): Promise<T> {
  try {
    return await call;
  } catch (error) {
    onFail?.(error);
    throw error;
  }
}
const status = (e: unknown) => (e instanceof ApiError ? e.status : 0);
const instrumented: typeof real = {
  ...real,
  createSong: (input) => {
    track("song_upload_started", {
      size_mb: Math.round(input.size / 1e5) / 10,
      mime: input.mime,
      duration_sec: Math.round(input.durationSec),
      has_artwork: !!input.artwork,
    });
    return tracked(real.createSong(input), (e) =>
      track("song_upload_failed", { stage: "create", status: status(e) }),
    );
  },
  importSong: (url) => {
    track("song_link_import_started", { host: safeHost(url) });
    return real.importSong(url);
  },
  retryImport: (id) => {
    track("separation_retried", { song_id: id, kind: "import" });
    return real.retryImport(id);
  },
  separate: (id, stems) => {
    track("separation_started", {
      song_id: id,
      stem_count: stems.length,
      stems: [...stems].sort().join(","),
    });
    return real.separate(id, stems);
  },
  cancelSeparation: (id) => {
    track("separation_cancelled", { song_id: id });
    return real.cancelSeparation(id);
  },
  patchSong: (id, patch) => {
    track("song_renamed", { song_id: id });
    return real.patchSong(id, patch);
  },
  deleteSong: (id) => {
    track("song_deleted", { song_id: id });
    return real.deleteSong(id).then((done) => {
      void forgetSong(id);
      return done;
    });
  },
  checkout: (input) => {
    track("checkout_started", {
      period: input.period,
      pending_song: !!input.pendingSongId,
    });
    return tracked(real.checkout(input), (e) =>
      track("checkout_failed", { period: input.period, status: status(e) }),
    );
  },
  portal: () => {
    track("billing_portal_opened");
    return real.portal();
  },
};
function safeHost(url: string) {
  try {
    return new URL(url).hostname;
  } catch {
    return "invalid";
  }
}
export const api: typeof real = MOCK ? mock : instrumented;

/** PUT embedded cover art to the signed URL from `POST /songs`. */
export async function uploadArtwork(
  songId: string,
  url: string,
  image: Blob,
): Promise<void> {
  if (MOCK) return mock.storeArtwork(songId, image);
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": image.type },
    body: image,
  });
  if (!response.ok) throw new Error(`Artwork upload failed (${response.status}).`);
}

export async function uploadFile(
  upload: UploadResponse["upload"],
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
) {
  if (MOCK) {
    for (let i = 1; i <= 5; i++) {
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      await new Promise((r) => setTimeout(r, 70));
      onProgress(i / 5);
    }
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest(),
      abort = () => xhr.abort();
    xhr.open("PUT", upload.url);
    Object.entries(upload.headers).forEach(([k, v]) =>
      xhr.setRequestHeader(k, v),
    );
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    const clean = () => signal?.removeEventListener("abort", abort);
    xhr.onload = () => {
      clean();
      if (xhr.status >= 200 && xhr.status < 300) {
        track("song_upload_completed", { size_mb: Math.round(file.size / 1e5) / 10 });
        resolve();
      } else {
        track("song_upload_failed", { stage: "put", status: xhr.status });
        reject(new Error(`Upload failed (${xhr.status}). Try again.`));
      }
    };
    xhr.onerror = () => {
      clean();
      track("song_upload_failed", { stage: "put", status: 0 });
      reject(
        new Error("Upload interrupted. Check your connection and try again."),
      );
    };
    xhr.onabort = () => {
      clean();
      track("song_upload_cancelled");
      reject(new DOMException("Cancelled", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    else xhr.send(file);
  });
}
