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
export { ApiError, allowanceError } from "./errors";
export const MOCK = import.meta.env.VITE_MOCK === "1";
async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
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
  me: () => request<Me>("/me"),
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
export const api: typeof real = MOCK ? mock : real;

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
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Upload failed (${xhr.status}). Try again.`));
    };
    xhr.onerror = () => {
      clean();
      reject(
        new Error("Upload interrupted. Check your connection and try again."),
      );
    };
    xhr.onabort = () => {
      clean();
      reject(new DOMException("Cancelled", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    else xhr.send(file);
  });
}
