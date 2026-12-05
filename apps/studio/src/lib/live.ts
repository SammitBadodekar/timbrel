/**
 * Live updates from `GET /api/events` (Server-Sent Events): `song` carries a
 * SongSummary whenever one of the user's songs or jobs changes, `analysis`
 * a `{songId}` when its chords and sections landed. Events are written into
 * the query cache; while the stream is down, the old polling takes over
 * (`useLive((s) => s.connected)` gates every refetchInterval).
 */
import { useEffect } from "react";
import { create } from "zustand";
import type { SongDetail, SongSummary } from "./api-types";
import { MOCK } from "./api";
import { queryClient, songsQuery } from "./queries";

export const useLive = create<{ connected: boolean }>(() => ({
  connected: false,
}));

const inFlight = (s: SongSummary) =>
  s.status === "processing" || s.status === "importing";

export function applySong(summary: SongSummary) {
  queryClient.setQueryData(
    songsQuery.queryKey,
    (old: { songs: SongSummary[] } | undefined) => {
      if (!old) return old;
      const i = old.songs.findIndex((s) => s.id === summary.id);
      if (i < 0) return { songs: [summary, ...old.songs] };
      // A job that settles is left to the Library's job strip, which flies
      // the cover into the grid and refreshes the list itself.
      if (inFlight(old.songs[i]!) && !inFlight(summary)) return old;
      const songs = [...old.songs];
      songs[i] = summary;
      return { songs };
    },
  );
  const key = ["song", summary.id];
  const detail = queryClient.getQueryData<SongDetail>(key);
  if (!detail) return;
  queryClient.setQueryData<SongDetail>(key, { ...detail, song: summary });
  // Files, analysis or the original appear with a status change: refetch.
  const before = detail.song;
  if (
    before.status !== summary.status ||
    before.job?.id !== summary.job?.id ||
    before.job?.status !== summary.job?.status
  )
    void queryClient.invalidateQueries({ queryKey: key });
}

/** Keeps one EventSource open while signed in (mounted by AppShell). */
export function useLiveUpdates() {
  useEffect(() => {
    if (MOCK || typeof EventSource === "undefined") return;
    let source: EventSource | null = null,
      retry: number | undefined,
      wasDown = false,
      stopped = false;
    const resync = () => {
      void queryClient.invalidateQueries({ queryKey: ["songs"] });
      void queryClient.invalidateQueries({ queryKey: ["song"] });
    };
    const open = () => {
      source = new EventSource("/api/events", { withCredentials: true });
      source.onopen = () => {
        useLive.setState({ connected: true });
        // Anything missed while the stream was down.
        if (wasDown) resync();
        wasDown = false;
      };
      source.onerror = () => {
        useLive.setState({ connected: false });
        wasDown = true;
        // CLOSED: the browser gave up (e.g. 401 or a proxy error); retry slowly.
        if (source?.readyState === EventSource.CLOSED && !stopped) {
          source.close();
          retry = window.setTimeout(open, 15_000);
        }
      };
      source.addEventListener("song", (e) => {
        try {
          applySong(JSON.parse((e as MessageEvent<string>).data));
        } catch {
          // ignore a malformed event; polling catches up
        }
      });
      source.addEventListener("analysis", (e) => {
        try {
          const { songId } = JSON.parse((e as MessageEvent<string>).data);
          void queryClient.invalidateQueries({ queryKey: ["song", songId] });
        } catch {
          // ignore
        }
      });
    };
    open();
    return () => {
      stopped = true;
      window.clearTimeout(retry);
      source?.close();
      useLive.setState({ connected: false });
    };
  }, []);
}
