/**
 * Spotify track → metadata (+ a YouTube video id when song.link knows one).
 * No Spotify API credentials: song.link/Odesli first, then the public
 * open.spotify.com page (og:/music: meta tags) and Spotify's oEmbed.
 */
import { ImportFailure } from "./errors";
import {
  isShortHost,
  notATrack,
  parseSpotifyUrl,
  trackUrl,
  UNSUPPORTED_MESSAGE,
  type SpotifyLink,
} from "./link";

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export interface ResolvedTrack {
  spotifyId: string;
  /** Canonical https://open.spotify.com/track/<id>. */
  url: string;
  title: string;
  artists: string[];
  album: string | null;
  durationSec: number | null;
  coverUrl: string | null;
  /** YouTube / YouTube Music video id from song.link, when it has one. */
  youtubeId: string | null;
}

const TIMEOUT_MS = 10_000;
const MAX_HTML = 2 * 1024 * 1024;
// Spotify serves the meta tags to crawlers; a browser UA gets the same SSR page.
const UA =
  "Mozilla/5.0 (compatible; TimbrelBot/1.0; +https://studio.timbrel.samz.in)";
const ALLOWED_REDIRECT_HOSTS = (host: string) =>
  isShortHost(host) ||
  host === "open.spotify.com" ||
  host === "spotify.com" ||
  host === "www.spotify.com" ||
  host.endsWith(".app.link");

async function readText(response: Response) {
  const text = await response.text();
  return text.length > MAX_HTML ? text.slice(0, MAX_HTML) : text;
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
export function youtubeIdFrom(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^(www|m|music)\./, "");
    const id =
      host === "youtu.be"
        ? parsed.pathname.slice(1)
        : host === "youtube.com"
          ? (parsed.searchParams.get("v") ??
            /^\/(?:shorts|embed)\/([^/]+)/.exec(parsed.pathname)?.[1])
          : null;
    return id && VIDEO_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Decodes the handful of entities Spotify uses in attribute values. */
function decode(value: string) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** All <meta property|name=… content=…> pairs, in either attribute order. */
export function metaTags(html: string): Map<string, string[]> {
  const tags = new Map<string, string[]>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attr = (name: string) =>
      new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(tag);
    const key = attr("property") ?? attr("name");
    const content = attr("content");
    if (!key || !content) continue;
    const k = (key[2] ?? key[3] ?? "").toLowerCase();
    const list = tags.get(k) ?? [];
    list.push(decode(content[2] ?? content[3] ?? "").trim());
    tags.set(k, list);
  }
  return tags;
}

export interface PageMeta {
  title: string | null;
  artists: string[];
  album: string | null;
  durationSec: number | null;
  coverUrl: string | null;
}

/** Reads the track page's Open Graph / music: tags. */
export function parseTrackPage(html: string): PageMeta {
  const tags = metaTags(html);
  const one = (key: string) => tags.get(key)?.[0] || null;
  // og:description: "Artist · Album · Song · 2019" (separator is U+00B7).
  const description = (one("og:description") ?? "")
    .split(/\s+·\s+/)
    .map((part) => part.trim());
  const songIndex = description.findIndex((part) => /^song$/i.test(part));
  const describedArtist =
    songIndex >= 2
      ? description[0]
      : description.length >= 3
        ? description[0]
        : null;
  const describedAlbum = songIndex >= 2 ? description[songIndex - 1] : null;
  let artists = (tags.get("music:musician_description") ?? [])
    .flatMap((value) => value.split(/\s*,\s*/))
    .filter(Boolean);
  if (!artists.length && describedArtist) artists = [describedArtist];
  if (!artists.length) {
    // <title>Song - song and lyrics by Artist | Spotify</title>
    const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1];
    const by = title && /\bby\s+(.+?)\s*\|\s*Spotify/i.exec(decode(title));
    if (by) artists = by[1]!.split(/\s*,\s*/).filter(Boolean);
  }
  const duration = Number(one("music:duration"));
  return {
    title: one("og:title"),
    artists,
    album: describedAlbum ?? null,
    durationSec: Number.isFinite(duration) && duration > 0 ? duration : null,
    coverUrl: one("og:image"),
  };
}

interface OdesliEntity {
  id?: string;
  type?: string;
  title?: string;
  artistName?: string;
  thumbnailUrl?: string;
  apiProvider?: string;
}
interface OdesliResponse {
  entityUniqueId?: string;
  entitiesByUniqueId?: Record<string, OdesliEntity>;
  linksByPlatform?: Record<
    string,
    { url?: string; entityUniqueId?: string } | undefined
  >;
}

export interface ResolverOptions {
  fetch?: Fetch;
  /** Optional song.link API key (raises its 10 requests/minute limit). */
  odesliKey?: string;
  log?: (message: string) => void;
}

export function createSpotifyResolver(options: ResolverOptions = {}) {
  const request = options.fetch ?? ((input, init) => fetch(input, init));
  const log = options.log ?? ((message) => console.warn("[import]", message));
  const get = (url: string, init: RequestInit = {}) =>
    request(url, {
      ...init,
      headers: { "User-Agent": UA, "Accept-Language": "en", ...init.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

  /** spotify.link/… → the track it points at (redirects followed by hand). */
  async function expand(shortUrl: string): Promise<string> {
    let current = shortUrl;
    for (let hop = 0; hop < 6; hop++) {
      const host = new URL(current).hostname.toLowerCase();
      if (!ALLOWED_REDIRECT_HOSTS(host)) break;
      if (host === "open.spotify.com") {
        const parsed = parseSpotifyUrl(new URL(current));
        if (parsed?.kind === "track") return parsed.id;
        break;
      }
      let response: Response;
      try {
        response = await get(current, { redirect: "manual" });
      } catch (error) {
        throw new ImportFailure(
          "failed",
          undefined,
          `short link fetch: ${String(error)}`,
        );
      }
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        current = new URL(location, current).toString();
        continue;
      }
      if (!response.ok) break;
      // Branch's fallback page embeds the destination in its markup.
      const html = await readText(response);
      const found =
        /open\.spotify\.com\\?\/(?:intl-[a-z-]+\\?\/)?(track|album|playlist|artist|episode|show)\\?\/([A-Za-z0-9]{22})/i.exec(
          html,
        );
      if (!found) break;
      if (found[1]!.toLowerCase() !== "track")
        throw notATrack(found[1]!.toLowerCase());
      return found[2]!;
    }
    throw new ImportFailure(
      "unsupported_link",
      UNSUPPORTED_MESSAGE,
      `short link did not lead to a track: ${shortUrl}`,
    );
  }

  async function odesli(url: string) {
    const params = new URLSearchParams({ url, userCountry: "US" });
    if (options.odesliKey) params.set("key", options.odesliKey);
    try {
      const response = await get(
        `https://api.song.link/v1-alpha.1/links?${params}`,
      );
      if (!response.ok) {
        log(`song.link returned ${response.status}`);
        return null;
      }
      const data = (await response.json()) as OdesliResponse;
      const entities = data.entitiesByUniqueId ?? {};
      const spotify =
        Object.values(entities).find((e) => e.apiProvider === "spotify") ??
        (data.entityUniqueId ? entities[data.entityUniqueId] : undefined);
      const yt =
        data.linksByPlatform?.youtubeMusic ?? data.linksByPlatform?.youtube;
      const ytEntity = yt?.entityUniqueId
        ? entities[yt.entityUniqueId]
        : undefined;
      return {
        title: spotify?.title?.trim() || null,
        artists: (spotify?.artistName ?? "").split(/\s*,\s*/).filter(Boolean),
        coverUrl: spotify?.thumbnailUrl || null,
        youtubeId:
          youtubeIdFrom(yt?.url) ??
          (ytEntity?.id && VIDEO_ID.test(ytEntity.id) ? ytEntity.id : null),
      };
    } catch (error) {
      log(`song.link failed: ${String(error)}`);
      return null;
    }
  }

  async function page(url: string): Promise<PageMeta | null> {
    try {
      const response = await get(url);
      if (response.status === 404) return null;
      if (!response.ok) {
        log(`spotify page returned ${response.status}`);
        return null;
      }
      return parseTrackPage(await readText(response));
    } catch (error) {
      log(`spotify page failed: ${String(error)}`);
      return null;
    }
  }

  async function oembed(url: string) {
    try {
      const response = await get(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`,
      );
      if (!response.ok) return null;
      const data = (await response.json()) as {
        title?: string;
        thumbnail_url?: string;
      };
      return {
        title: data.title?.trim() || null,
        coverUrl: data.thumbnail_url || null,
      };
    } catch {
      return null;
    }
  }

  return async function resolve(link: SpotifyLink): Promise<ResolvedTrack> {
    const spotifyId = link.kind === "track" ? link.id : await expand(link.url);
    const url = trackUrl(spotifyId);
    const [fromOdesli, fromPage] = await Promise.all([odesli(url), page(url)]);
    const fromOembed =
      fromOdesli?.title || fromPage?.title ? null : await oembed(url);
    const title = fromOdesli?.title || fromPage?.title || fromOembed?.title;
    if (!title)
      throw new ImportFailure("not_found", undefined, `no metadata for ${url}`);
    const artists = fromOdesli?.artists.length
      ? fromOdesli.artists
      : (fromPage?.artists ?? []);
    return {
      spotifyId,
      url,
      title: title.slice(0, 300),
      artists: artists.map((a) => a.slice(0, 300)),
      album: fromPage?.album ?? null,
      durationSec: fromPage?.durationSec ?? null,
      coverUrl:
        fromOdesli?.coverUrl ??
        fromPage?.coverUrl ??
        fromOembed?.coverUrl ??
        null,
      youtubeId: fromOdesli?.youtubeId ?? null,
    };
  };
}

export type TrackResolver = ReturnType<typeof createSpotifyResolver>;
