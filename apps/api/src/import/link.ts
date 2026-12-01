/**
 * Spotify link parsing for "import a song from a link". Only single Spotify
 * tracks are accepted; everything else gets a message the UI can show as is.
 * Pure: no network. Short links (spotify.link) are expanded later by the
 * resolver, because that needs a request.
 */
import { ImportFailure } from "./errors";

export type SpotifyLink =
  | { kind: "track"; id: string; url: string }
  | { kind: "short"; url: string };

const TRACK_ID = /^[A-Za-z0-9]{22}$/;
const SHORT_HOSTS = new Set(["spotify.link", "spotify.app.link"]);
const OTHER_KINDS: Record<string, string> = {
  album: "an album",
  playlist: "a playlist",
  artist: "an artist page",
  episode: "a podcast episode",
  show: "a podcast",
  user: "a profile",
  collection: "a collection",
  audiobook: "an audiobook",
};

export const trackUrl = (id: string) => `https://open.spotify.com/track/${id}`;

export const UNSUPPORTED_MESSAGE = "Paste a Spotify song link.";
const unsupported = () =>
  new ImportFailure("unsupported_link", UNSUPPORTED_MESSAGE);
export const notATrack = (kind: string) =>
  new ImportFailure(
    "not_a_track",
    `That’s ${OTHER_KINDS[kind] ?? "not a song"} on Spotify. Paste a link to a single song.`,
  );

/** First URL or spotify: URI in pasted text ("Listen to … https://…?si=…"). */
function extract(text: string): string | null {
  const match = /(https?:\/\/[^\s<>"']+|spotify:[a-z]+:[A-Za-z0-9]+)/i.exec(
    text,
  );
  if (match) return match[1]!;
  // Bare "open.spotify.com/track/…" without a scheme.
  const bare = /((?:open\.)?spotify\.(?:com|link|app\.link)\/[^\s<>"']+)/i.exec(
    text,
  );
  return bare ? `https://${bare[1]}` : null;
}

function fromUri(uri: string): SpotifyLink {
  const [, kind = "", id = ""] = uri.split(":");
  if (kind.toLowerCase() === "track" && TRACK_ID.test(id))
    return { kind: "track", id, url: trackUrl(id) };
  if (kind.toLowerCase() in OTHER_KINDS) throw notATrack(kind.toLowerCase());
  throw unsupported();
}

/**
 * Parses an open.spotify.com URL. Also used on the target of a short link.
 * Returns null when the host isn't Spotify's web player.
 */
export function parseSpotifyUrl(url: URL): SpotifyLink | null {
  const host = url.hostname.toLowerCase();
  if (host !== "open.spotify.com" && host !== "play.spotify.com") return null;
  // /intl-de/track/<id>, /embed/track/<id>, /track/<id>
  const parts = url.pathname
    .split("/")
    .filter(Boolean)
    .filter(
      (part, i) => !(i === 0 && /^intl-[a-z]{2}(-[a-z]{2})?$/i.test(part)),
    )
    .filter((part) => part !== "embed");
  const [kind = "", id = ""] = parts;
  if (kind === "track" && TRACK_ID.test(id))
    return { kind: "track", id, url: trackUrl(id) };
  // An album link with ?highlight=spotify:track:<id> points at one song.
  const highlight = url.searchParams.get("highlight");
  if (highlight?.startsWith("spotify:track:")) return fromUri(highlight);
  if (kind in OTHER_KINDS) throw notATrack(kind);
  throw unsupported();
}

/** Throws ImportFailure("unsupported_link" | "not_a_track") with UI copy. */
export function parseSpotifyLink(input: string): SpotifyLink {
  const raw = extract(input.trim().slice(0, 2048));
  if (!raw) throw unsupported();
  if (/^spotify:/i.test(raw)) return fromUri(raw);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw unsupported();
  }
  if (url.protocol !== "https:" && url.protocol !== "http:")
    throw unsupported();
  if (url.username || url.password || url.port) throw unsupported();
  const host = url.hostname.toLowerCase();
  if (SHORT_HOSTS.has(host)) {
    if (url.pathname.length < 2) throw unsupported();
    return { kind: "short", url: `https://${host}${url.pathname}` };
  }
  const parsed = parseSpotifyUrl(url);
  if (!parsed) throw unsupported();
  return parsed;
}

export const isShortHost = (host: string) => SHORT_HOSTS.has(host);
