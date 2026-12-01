import { useState, type CSSProperties } from "react";
import type { SongSummary } from "../../lib/api-types";
import { GeneratedCover } from "./GeneratedCover";
import type { CoverFamily } from "./generate";

/** Cover art to show for a song: uploaded/imported artwork when present. */
export const artworkOf = (song: Pick<SongSummary, "artworkUrl" | "coverUrl">) =>
  song.artworkUrl || song.coverUrl || null;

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
}: {
  song: SongSummary;
  family?: CoverFamily;
  className?: string;
  style?: CSSProperties;
}) {
  const url = artworkOf(song);
  const [failed, setFailed] = useState<string | null>(null);
  if (url && failed !== url)
    return (
      <img
        className={className}
        style={style}
        src={url}
        alt=""
        draggable={false}
        decoding="async"
        loading="lazy"
        data-cover="art"
        onError={() => setFailed(url)}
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
