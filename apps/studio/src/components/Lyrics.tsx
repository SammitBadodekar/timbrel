import { useRef } from "react";
import { activeLyricIndex } from "@core/lyrics";
import { useStudioStore } from "../store/studioStore";
import { useClock } from "../lib/animation";

/** Lyrics drawer content. The active line follows the audio clock. */
export default function Lyrics() {
  const lyrics = useStudioStore((s) => s.lyrics),
    loading = useStudioStore((s) => s.lyricsLoading);
  const list = useRef<HTMLUListElement>(null),
    previous = useRef(-1);
  useClock((time) => {
    if (!lyrics?.synced) return;
    const index = activeLyricIndex(lyrics.lines, time);
    if (index === previous.current) return;
    previous.current = index;
    list.current?.querySelectorAll("li").forEach((el, i) => {
      el.dataset.active = String(i === index);
      el.dataset.past = String(i < index);
    });
    const active = list.current?.children[index] as HTMLElement | undefined;
    if (active && useStudioStore.getState().playing)
      active.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
        block: "center",
      });
  });
  return (
    <div className="mx-lyrics" id="lyrics-panel">
      {loading ? (
        <div className="mx-lyrics-skeleton" aria-label="Loading lyrics" />
      ) : lyrics ? (
        <>
          <p className="mx-lyrics-source">
            {lyrics.synced ? "Synced lyrics" : "Lyrics"} · {lyrics.source}
          </p>
          <ul ref={list}>
            {lyrics.lines.map((line, i) => (
              <li key={i} data-active={false}>
                {lyrics.synced ? (
                  <button onClick={() => useStudioStore.getState().seek(line.timeSec)}>
                    {line.text || "♪"}
                  </button>
                ) : (
                  <p>{line.text}</p>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <div className="mx-lyrics-empty">
          <p>No lyrics found for this song.</p>
          <p>There’s still plenty to hear in the mix.</p>
        </div>
      )}
    </div>
  );
}
