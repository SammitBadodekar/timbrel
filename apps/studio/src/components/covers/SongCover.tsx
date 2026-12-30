import { useState, type CSSProperties } from "react";
import type { SongSummary } from "../../lib/api-types";
import { GeneratedCover } from "./GeneratedCover";
import type { CoverFamily } from "./generate";

/** Cover art to show for a song: uploaded/imported artwork when present. */
export const artworkOf = (song: Pick<SongSummary, "artworkUrl" | "coverUrl">) =>
  song.artworkUrl || song.coverUrl || null;

/**
 * Artwork links are signed again on every request. Keep using the first link
 * for a picture while it is valid (1 h), so the image isn't downloaded again,
 * blank meanwhile, each time a song or the library refreshes.
 */
const REUSE_MS = 50 * 60_000;
const links = new Map<string, { url: string; at: number }>();
const pathOf = (url: string) => url.split("?")[0]!;
function steady(url: string) {
  const known = links.get(pathOf(url));
  if (known && Date.now() - known.at < REUSE_MS) return known.url;
  links.set(pathOf(url), { url, at: Date.now() });
  return url;
}
/** The song last opened: its card's cover is the one that flies back. */
let lastOpened = "";

/**
 * Real artwork when the song has it, otherwise the generated cover. Songs
 * without stems (not separated, failed, importing) get the mono dot cover.
 * Broken artwork URLs (expired signatures) fall back to the generated cover.
 */
export function SongCover({
  song,
  family,
  className,
  style,
  priority = false,
}: {
  song: SongSummary;
  family?: CoverFamily;
  className?: string;
  style?: CSSProperties;
  /** Draw with the page, not after it (the mixer's cover). */
  priority?: boolean;
}) {
  const signed = artworkOf(song);
  const url = signed && steady(signed);
  if (priority) lastOpened = song.id;
  const now = priority || lastOpened === song.id;
  const [failed, setFailed] = useState<string | null>(null);
  if (url && failed !== url)
    return (
      <img
        className={className}
        style={style}
        src={url}
        alt=""
        draggable={false}
        decoding={now ? "sync" : "async"}
        loading={now ? "eager" : "lazy"}
        data-cover="art"
        onError={() => {
          links.delete(pathOf(url));
          setFailed(url);
        }}
      />
    );
  const separated = song.status === "ready" && song.stems.length > 0;
  return (
    <GeneratedCover
      className={className}
      style={style}
      id={song.id}
      stems={separated ? song.stems : []}
      energy={song.stemEnergy}
      bpm={song.bpm}
      mono={!separated}
      family={family}
    />
  );
}
