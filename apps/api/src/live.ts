/**
 * Live updates for the studio: an in-process pub/sub (one API container) fed
 * by every song/job change, and the `GET /api/events` Server-Sent Events
 * stream that relays one user's events to their open tabs.
 */
import type { SongSummary } from "./types";

export type LiveEvent =
  | { event: "song"; data: SongSummary }
  | { event: "analysis"; data: { songId: string } };
type Listener = (event: LiveEvent) => void;

/** Comment line sent this often so proxies and browsers keep the stream open. */
export const HEARTBEAT_MS = 15_000;

export class LiveUpdates {
  private readonly listeners = new Map<string, Set<Listener>>();

  subscribe(userId: string, listener: Listener) {
    let set = this.listeners.get(userId);
    if (!set) this.listeners.set(userId, (set = new Set()));
    set.add(listener);
    return () => {
      set.delete(listener);
      if (!set.size && this.listeners.get(userId) === set)
        this.listeners.delete(userId);
    };
  }

  /** Whether anyone is listening: lets publishers skip building payloads. */
  watching(userId: string) {
    return !!this.listeners.get(userId)?.size;
  }

  /** Open streams (all users); for tests and diagnostics. */
  get connections() {
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }

  publish(userId: string, event: LiveEvent) {
    for (const listener of this.listeners.get(userId) ?? []) {
      try {
        listener(event);
      } catch (error) {
        console.warn("[live]", error);
      }
    }
  }

  /**
   * The SSE response for one user. Ends (and unsubscribes) when the client
   * disconnects: Bun cancels the body stream and aborts the request signal.
   * No buffering anywhere on the way: Caddy flushes `text/event-stream`, and
   * `X-Accel-Buffering: no` covers nginx-style proxies.
   */
  stream(userId: string, signal?: AbortSignal, heartbeatMs = HEARTBEAT_MS) {
    const encoder = new TextEncoder();
    let cleanup = () => {};
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        let closed = false;
        const send = (text: string) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(text));
          } catch {
            cleanup(); // the client is gone
          }
        };
        const unsubscribe = this.subscribe(userId, ({ event, data }) =>
          send(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
        );
        const timer = setInterval(() => send(": heartbeat\n\n"), heartbeatMs);
        cleanup = () => {
          if (closed) return;
          closed = true;
          clearInterval(timer);
          unsubscribe();
          signal?.removeEventListener("abort", cleanup);
          try {
            controller.close();
          } catch {
            // already closed or cancelled
          }
        };
        signal?.addEventListener("abort", cleanup, { once: true });
        // First bytes go out at once so proxies commit to streaming.
        send("retry: 3000\n: connected\n\n");
        if (signal?.aborted) cleanup();
      },
      cancel: () => cleanup(),
    });
    return new Response(body, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
      },
    });
  }
}
