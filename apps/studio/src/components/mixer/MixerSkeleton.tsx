import { ArrowLeft } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { SongSummary } from "../../lib/api-types";
import { SongCover } from "../covers/SongCover";
import { coverTransitionName } from "../library/JobCard";
import type { MixerLayout } from "./layout";

/**
 * Mixer placeholder while the song request is pending: same frame, breathing
 * lanes. Coming from the library the song is already known, so its cover and
 * title are in place from the first frame (the cover glides over from its card).
 */
export function MixerSkeleton({ song, layout }: { song?: SongSummary; layout: MixerLayout }) {
  return (
    <div className="mx-root" data-layout={layout} aria-busy="true" aria-label="Loading the mixer">
      {layout !== "landscape" && (
        <header className="mx-top">
          <Link to="/" className="mx-back" aria-label="Back to library">
            <ArrowLeft size={18} />
          </Link>
          {song ? (
            <div className="mx-title">
              <span
                className="mx-cover"
                style={{ viewTransitionName: coverTransitionName(song.id) }}
                aria-hidden="true"
              >
                <SongCover song={song} priority />
              </span>
              <div className="mx-title-text">
                <h1>
                  <span>{song.title}</span>
                  <span className="mx-artist">{song.artist || "Your upload"}</span>
                </h1>
                <p className="mx-sub">&nbsp;</p>
              </div>
            </div>
          ) : (
            <span className="mx-skel mx-skel-title" />
          )}
        </header>
      )}
      <section className="mx-panel">
        <div className="mx-skel-head" />
        <div className="mx-skel-lanes">
          {Array.from({ length: Math.min(7, song?.stems.length || 6) }, (_, i) => (
            <div key={i} className="mx-skel-lane">
              <span className="mx-skel mx-skel-name" />
              <span className="mx-breathe" />
            </div>
          ))}
        </div>
        <div className="mx-skel-transport" />
      </section>
    </div>
  );
}
