/**
 * Keeps downloaded stems in the browser (Cache Storage), so reopening or
 * reloading a song doesn't download them again.
 *
 * The API signs a new link on every load, so the HTTP cache never matches.
 * The path under the signature names one finished split, whose files never
 * change, so entries are keyed by the path alone. A link still comes from the
 * API first, so only the song's owner gets this far.
 *
 * Holds the most recently opened songs. Deleting a song drops its files and
 * signing out drops everything. Caching is best effort: any failure (private
 * mode, full disk) falls back to the network.
 */
const CACHE = "timbrel-stems-v1";
/** About 30 MB each for a six-stem song. */
const MAX_SONGS = 15;
const INDEX = "/__stem-cache/index";
/** `[<bucket>/]separations/<song>/<separation>/<file>` */
const SPLIT_FILE = /\/separations\/([^/]+)\/([^/]+)\/(.+)$/;

const open = async () => {
  try {
    return "caches" in window ? await caches.open(CACHE) : null;
  } catch {
    return null;
  }
};
const keyOf = (url: string) => {
  const m = SPLIT_FILE.exec(new URL(url, location.origin).pathname);
  return m && { song: m[1]!, split: m[2]!, key: `/__stem-cache/${m[1]}/${m[2]}/${m[3]}` };
};
const drop = async (cache: Cache, match: (path: string) => boolean) => {
  for (const req of await cache.keys())
    if (match(new URL(req.url).pathname)) await cache.delete(req);
};

/** `fetch` for a split's file: from the browser's copy when there is one. */
export async function fetchCached(url: string, signal: AbortSignal): Promise<Response> {
  const file = keyOf(url),
    cache = file && (await open());
  if (!file || !cache) return fetch(url, { signal });
  const hit = await cache.match(file.key).catch(() => undefined);
  if (hit) return hit;
  const res = await fetch(url, { signal });
  if (res.status !== 200) return res;
  // Stored only once the whole body arrived; never delays the caller.
  void cache.put(file.key, res.clone()).catch(() => {});
  return res;
}

/** Marks a song as just opened; drops its older splits and the oldest songs. */
export async function keepSong(url: string): Promise<void> {
  try {
    const file = keyOf(url),
      cache = file && (await open());
    if (!file || !cache) return;
    const saved = await cache.match(INDEX);
    const previous = saved ? ((await saved.json()) as string[]) : [];
    const songs = [file.song, ...previous.filter((id) => id !== file.song)].slice(0, MAX_SONGS);
    await cache.put(INDEX, Response.json(songs));
    await drop(cache, (path) => {
      if (path === INDEX) return false;
      const [, , song, split] = path.split("/");
      return song === file.song ? split !== file.split : !songs.includes(song!);
    });
  } catch {
    // Best effort.
  }
}

/** The song was deleted: its audio goes from this browser too. */
export async function forgetSong(id: string): Promise<void> {
  try {
    const cache = await open();
    if (cache) await drop(cache, (path) => path.startsWith(`/__stem-cache/${id}/`));
  } catch {
    // Best effort.
  }
}

/** Signing out leaves no audio behind on a shared computer. */
export async function clearStemCache(): Promise<void> {
  try {
    if ("caches" in window) await caches.delete(CACHE);
  } catch {
    // Best effort.
  }
}
