/** Download progress of a song's audio, for the mixer's loading state. */
export interface LoadProgress {
  /** 0–1 per file ("original" while the upload itself is loading). */
  files: Record<string, number>;
  /** 0–1 over all files; 1 = downloaded, being decoded. */
  total: number;
}

/** Loads quicker than this (already in this browser) never show a loading state. */
const SHOW_AFTER_MS = 250;
const UPDATE_EVERY_MS = 100;

/**
 * Collects per-file progress and reports it at most ten times a second,
 * starting only once the load has taken long enough to be worth showing.
 */
export function trackProgress(names: string[], report: (p: LoadProgress) => void) {
  const files: Record<string, number> = Object.fromEntries(names.map((n) => [n, 0]));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    timer = undefined;
    const values = Object.values(files);
    report({
      files: { ...files },
      total: values.reduce((a, b) => a + b, 0) / Math.max(1, values.length),
    });
  };
  timer = setTimeout(flush, SHOW_AFTER_MS);
  return {
    set(name: string, fraction: number) {
      files[name] = fraction;
      timer ??= setTimeout(flush, UPDATE_EVERY_MS);
    },
    stop() {
      clearTimeout(timer);
      // Late chunks of an aborted load must not report again.
      timer = -1 as unknown as typeof timer;
    },
  };
}

/** `res.arrayBuffer()`, reporting how much of the body has arrived. */
export async function readWithProgress(
  res: Response,
  onProgress: (fraction: number) => void,
): Promise<ArrayBuffer> {
  const size = Number(res.headers.get("content-length"));
  if (!res.body || !size) {
    const bytes = await res.arrayBuffer();
    onProgress(1);
    return bytes;
  }
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let read = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    read += value.length;
    onProgress(Math.min(1, read / size));
  }
  onProgress(1);
  return new Blob(chunks).arrayBuffer();
}
