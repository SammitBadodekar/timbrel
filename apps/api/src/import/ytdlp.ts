/**
 * yt-dlp runner for the hosted importer: YouTube search + audio download.
 * Ported from apps/desktop/src/main/youtube/ytdlp.ts, plus the bypass knobs a
 * datacenter IP needs (cookies, proxy, PO-token provider) and hard limits.
 */
import {
  copyFile,
  chmod,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { YtCandidate } from "@timbrel/core";
import { ImportFailure, mapYtDlpError } from "./errors";

export interface YtDlpConfig {
  /** Executable; defaults to `yt-dlp` on PATH. */
  binary?: string;
  /** Netscape cookies.txt (mounted read-only). Copied per run: yt-dlp rewrites it. */
  cookiesFile?: string;
  /** Proxy URL for yt-dlp traffic only. */
  proxy?: string;
  /** bgutil PO-token provider base URL (needs the bgutil plugin installed). */
  potUrl?: string;
  /** JS runtime for YouTube's challenges. */
  jsRuntime?: string;
  maxSeconds: number;
  maxBytes: number;
  /** Kill a yt-dlp process after this long. */
  timeoutMs?: number;
}

export interface DownloadedAudio {
  path: string;
  size: number;
  mime: string;
  durationSec: number | null;
  title: string | null;
}

export interface AudioDownloader {
  search(query: string, limit: number): Promise<YtCandidate[]>;
  download(videoId: string, destDir: string): Promise<DownloadedAudio>;
}

const MIME: Record<string, string> = {
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  webm: "audio/webm",
  opus: "audio/ogg",
  ogg: "audio/ogg",
  mp3: "audio/mpeg",
  aac: "audio/aac",
  flac: "audio/flac",
  wav: "audio/wav",
};

/** Flags shared by every invocation (network/bypass config). */
export function baseArgs(config: YtDlpConfig, cookieCopy: string | null) {
  const args = [
    "--ignore-config",
    "--no-warnings",
    "--no-playlist",
    "--no-cache-dir",
    "--socket-timeout",
    "20",
    "--retries",
    "2",
    "--js-runtimes",
    config.jsRuntime ?? "deno",
  ];
  if (cookieCopy) args.push("--cookies", cookieCopy);
  if (config.proxy) args.push("--proxy", config.proxy);
  if (config.potUrl)
    args.push(
      "--extractor-args",
      `youtubepot-bgutilhttp:base_url=${config.potUrl}`,
    );
  return args;
}

export function downloadArgs(
  config: YtDlpConfig,
  cookieCopy: string | null,
  videoId: string,
  destDir: string,
) {
  return [
    ...baseArgs(config, cookieCopy),
    "-f",
    "bestaudio/best",
    "--max-filesize",
    `${Math.floor(config.maxBytes / (1024 * 1024))}M`,
    "--match-filter",
    `!is_live & duration <= ${config.maxSeconds}`,
    "--no-progress",
    "--no-part",
    "-o",
    join(destDir, "audio.%(ext)s"),
    "--print-to-file",
    "after_move:%(filepath)s\t%(duration)s\t%(title)s",
    join(destDir, "result.tsv"),
    `https://www.youtube.com/watch?v=${videoId}`,
  ];
}

export function searchArgs(
  config: YtDlpConfig,
  cookieCopy: string | null,
  query: string,
  limit: number,
) {
  return [
    ...baseArgs(config, cookieCopy),
    "--flat-playlist",
    "--print",
    "%(id)s\t%(title)s\t%(duration)s\t%(channel)s",
    // Search results are a playlist; --no-playlist must not stop the listing.
    "--yes-playlist",
    `ytsearch${limit}:${query.replace(/[\r\n]+/g, " ")}`,
  ];
}

export function parseSearchOutput(out: string): YtCandidate[] {
  const cell = (v: string | undefined) => (v && v !== "NA" ? v : null);
  return out
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [id, title, duration, channel] = line.split("\t");
      const dur = Number(cell(duration) ?? NaN);
      return {
        id: id ?? "",
        title: title ?? "",
        durationSec: Number.isFinite(dur) ? dur : null,
        channel: cell(channel),
      };
    })
    .filter((c) => /^[A-Za-z0-9_-]{11}$/.test(c.id));
}

/** Redacts secrets (proxy credentials, cookie paths) from logged output. */
export function redact(text: string, config: YtDlpConfig) {
  let out = text;
  if (config.proxy) out = out.split(config.proxy).join("<proxy>");
  if (config.cookiesFile) out = out.split(config.cookiesFile).join("<cookies>");
  return out.replace(/\/[^\s'"]*cookies[^\s'"]*/gi, "<cookies>");
}

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

async function run(
  binary: string,
  args: string[],
  timeoutMs: number,
): Promise<RunResult> {
  let proc: ReturnType<typeof Bun.spawn>;
  try {
    proc = Bun.spawn([binary, ...args], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, PYTHONUNBUFFERED: "1" },
    });
  } catch (error) {
    throw new ImportFailure(
      "temporarily_unavailable",
      undefined,
      `spawn ${binary}: ${String(error)}`,
    );
  }
  const stdout = new Response(proc.stdout as ReadableStream).text();
  const stderr = new Response(proc.stderr as ReadableStream).text();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  try {
    const code = await Promise.race([proc.exited, timeout]);
    if (code === "timeout") {
      proc.kill("SIGKILL");
      // Don't wait for the pipes: a child (ffmpeg) may still hold them open.
      throw new ImportFailure(
        "timeout",
        undefined,
        `yt-dlp killed after ${timeoutMs} ms`,
      );
    }
    return { code, stdout: await stdout, stderr: await stderr };
  } finally {
    clearTimeout(timer);
  }
}

export function createYtDlp(config: YtDlpConfig): AudioDownloader {
  const binary = config.binary || "yt-dlp";
  const timeoutMs = config.timeoutMs ?? 180_000;

  /** Per-run private copy of the cookie jar; yt-dlp writes back to it. */
  async function withCookies<T>(
    dir: string | null,
    fn: (cookieCopy: string | null) => Promise<T>,
  ): Promise<T> {
    if (!config.cookiesFile) return fn(null);
    // An empty jar (the deploy mounts one even when unused) means no cookies.
    const jar = await stat(config.cookiesFile).catch(() => null);
    if (jar && (!jar.isFile() || jar.size === 0)) return fn(null);
    const own = dir ? null : await mkdtemp(join(tmpdir(), "timbrel-ytc-"));
    const copy = join(dir ?? own!, `cookies-${crypto.randomUUID()}.txt`);
    try {
      await copyFile(config.cookiesFile, copy);
      await chmod(copy, 0o600);
    } catch (error) {
      if (own) await rm(own, { recursive: true, force: true });
      throw new ImportFailure(
        "temporarily_unavailable",
        undefined,
        `cookies file unreadable: ${(error as NodeJS.ErrnoException).code ?? "error"}`,
      );
    }
    try {
      return await fn(copy);
    } finally {
      await rm(own ?? copy, { recursive: true, force: true });
    }
  }

  const fail = (result: RunResult) => {
    const failure = mapYtDlpError(`${result.stderr}\n${result.stdout}`);
    return new ImportFailure(
      failure.code,
      failure.userMessage,
      redact(
        `exit ${result.code}: ${result.stderr.trim().slice(-2000)}`,
        config,
      ),
    );
  };

  return {
    async search(query, limit) {
      return withCookies(null, async (cookies) => {
        const result = await run(
          binary,
          searchArgs(config, cookies, query, limit),
          60_000,
        );
        if (result.code !== 0) throw fail(result);
        return parseSearchOutput(result.stdout);
      });
    },

    async download(videoId, destDir) {
      return withCookies(destDir, async (cookies) => {
        const result = await run(
          binary,
          downloadArgs(config, cookies, videoId, destDir),
          timeoutMs,
        );
        if (result.code !== 0) throw fail(result);
        const combined = `${result.stdout}\n${result.stderr}`;
        let line = "";
        try {
          line =
            (await readFile(join(destDir, "result.tsv"), "utf8"))
              .trim()
              .split("\n")
              .at(-1) ?? "";
        } catch {
          // No file printed: the filter or size limit skipped the download.
        }
        if (!line) {
          if (/does not pass filter|is_live|duration/i.test(combined))
            throw new ImportFailure(
              "too_long",
              undefined,
              redact(combined.slice(-1000), config),
            );
          if (/max-?filesize/i.test(combined))
            throw new ImportFailure(
              "too_large",
              undefined,
              redact(combined.slice(-1000), config),
            );
          throw fail(result);
        }
        const [, duration, title] = line.split("\t");
        // Find the file ourselves rather than trusting a printed path.
        const file = (await readdir(destDir)).find((name) =>
          name.startsWith("audio."),
        );
        if (!file) throw fail(result);
        const path = join(destDir, file);
        const size = (await stat(path)).size;
        const ext = file.split(".").pop()!.toLowerCase();
        const seconds = Number(duration);
        if (size > config.maxBytes) throw new ImportFailure("too_large");
        if (Number.isFinite(seconds) && seconds > config.maxSeconds)
          throw new ImportFailure("too_long");
        return {
          path,
          size,
          mime: MIME[ext] ?? "audio/webm",
          durationSec: Number.isFinite(seconds) && seconds > 0 ? seconds : null,
          title: title && title !== "NA" ? title : null,
        };
      });
    },
  };
}
