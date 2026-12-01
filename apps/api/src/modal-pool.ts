/**
 * Spreads separation jobs across several Modal workspaces (each with its own
 * credits) and keeps every job's status polls on the workspace that ran it.
 *
 * Call ids are stored as `<backend>:<callId>`; an unprefixed id from before
 * pooling belongs to the first backend. A backend that refuses a submission
 * (5xx, 402, 429, connection failure) cools down and the next one is tried.
 * Timeouts after the request was sent are not retried elsewhere: the job may
 * already be running, and a second submission would pay for it twice.
 *
 * `requeue` handles the other way a workspace can stall: it accepts the job
 * but no GPU starts it (capacity, or a new workspace's GPU concurrency cap).
 * The old call is cancelled first; only then is the job resubmitted, skipping
 * the stalled workspace, which also cools down briefly.
 */
import type { ModalClient } from "./clients";

export interface ModalBackend {
  name: string;
  url: string;
  key: string;
  secret: string;
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const NAME = /^[a-z0-9-]{1,32}$/;

export function parseModalBackends(
  raw: string | undefined,
  single: { url: string; key: string; secret: string },
): ModalBackend[] {
  if (!raw?.trim())
    return single.url
      ? [
          {
            name: "default",
            url: single.url,
            key: single.key,
            secret: single.secret,
          },
        ]
      : [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("MODAL_BACKENDS must be a JSON array");
  }
  if (!Array.isArray(value) || value.length === 0)
    throw new Error("MODAL_BACKENDS must be a non-empty JSON array");
  const names = new Set<string>();
  return value.map((entry, index) => {
    const item = entry as Partial<ModalBackend>;
    const name = item.name ?? "";
    if (!NAME.test(name) || names.has(name))
      throw new Error(`MODAL_BACKENDS[${index}] needs a unique lowercase name`);
    names.add(name);
    let url: URL;
    try {
      url = new URL(item.url ?? "");
    } catch {
      throw new Error(`MODAL_BACKENDS[${index}] has an invalid url`);
    }
    if (url.protocol !== "https:" && url.protocol !== "http:")
      throw new Error(`MODAL_BACKENDS[${index}] has an invalid url`);
    if (!item.key || !item.secret)
      throw new Error(`MODAL_BACKENDS[${index}] needs key and secret`);
    return {
      name,
      url: url.toString().replace(/\/$/, ""),
      key: item.key,
      secret: item.secret,
    };
  });
}

class Refused extends Error {}

export function createModalPool(
  backends: ModalBackend[],
  options: {
    fetch?: Fetch;
    now?: () => number;
    cooldownMs?: number;
    stallCooldownMs?: number;
  } = {},
): ModalClient &
  Required<Pick<ModalClient, "requeue" | "cancel">> & {
    status(): { name: string; coolingUntil: number }[];
  } {
  const request = options.fetch ?? ((input, init) => fetch(input, init)),
    now = options.now ?? Date.now,
    cooldownMs = options.cooldownMs ?? 10 * 60_000,
    stallCooldownMs = options.stallCooldownMs ?? 3 * 60_000;
  const coolingUntil = new Map<string, number>();
  let next = 0;

  async function call(backend: ModalBackend, path: string, init?: RequestInit) {
    let response: Response;
    try {
      response = await request(`${backend.url}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          "Modal-Key": backend.key,
          "Modal-Secret": backend.secret,
        },
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      // A refused connection never reached Modal; a timeout might have.
      if ((error as Error).name === "TimeoutError") throw error;
      throw new Refused(`${backend.name} unreachable`);
    }
    if (
      response.status >= 500 ||
      response.status === 402 ||
      response.status === 429
    )
      throw new Refused(`${backend.name} refused (${response.status})`);
    if (!response.ok) throw new Error(`Modal failed (${response.status})`);
    return response.json();
  }

  function backendFor(callId: string) {
    const split = callId.indexOf(":");
    if (split === -1) return { backend: backends[0], id: callId };
    return {
      backend: backends.find((b) => b.name === callId.slice(0, split)),
      id: callId.slice(split + 1),
    };
  }

  async function submit(
    input: Parameters<ModalClient["start"]>[0],
    skip?: ModalBackend,
  ) {
    if (!backends.length) throw new Error("modal_not_configured");
    // Round-robin spreads credit use; cooling backends go last, not away,
    // so a fully cooled pool still tries every workspace once.
    const order = backends
      .map((_, i) => backends[(next + i) % backends.length]!)
      .filter((b) => b !== skip);
    next = (next + 1) % backends.length;
    const ready = order.filter((b) => (coolingUntil.get(b.name) ?? 0) <= now());
    const cooling = order.filter((b) => !ready.includes(b));
    let lastError: unknown;
    for (const backend of [...ready, ...cooling]) {
      try {
        const result = (await call(backend, "/web/jobs", {
          method: "POST",
          body: JSON.stringify(input),
        })) as { callId?: unknown };
        if (typeof result.callId !== "string" || !result.callId)
          throw new Error("Invalid Modal response");
        coolingUntil.delete(backend.name);
        return { callId: `${backend.name}:${result.callId}` };
      } catch (error) {
        lastError = error;
        if (!(error instanceof Refused)) throw error;
        coolingUntil.set(backend.name, now() + cooldownMs);
        console.warn("[modal-pool]", error.message);
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error("modal_unavailable");
  }

  return {
    start: (input) => submit(input),
    async cancel(callId) {
      const { backend, id } = backendFor(callId);
      if (!backend) return false;
      try {
        await call(backend, `/web/jobs/${encodeURIComponent(id)}/cancel`, {
          method: "POST",
        });
        return true;
      } catch (error) {
        console.warn("[modal-pool] could not cancel job", error);
        return false;
      }
    },
    async requeue(input, previousCallId) {
      const { backend, id } = backendFor(previousCallId);
      if (!backend || backends.length < 2) return null;
      try {
        await call(backend, `/web/jobs/${encodeURIComponent(id)}/cancel`, {
          method: "POST",
        });
      } catch (error) {
        console.warn("[modal-pool] could not cancel stalled job", error);
        return null;
      }
      coolingUntil.set(
        backend.name,
        Math.max(coolingUntil.get(backend.name) ?? 0, now() + stallCooldownMs),
      );
      console.warn(`[modal-pool] ${backend.name} stalled; moving the job`);
      return submit(input, backend);
    },
    async poll(callId) {
      const { backend, id } = backendFor(callId);
      if (!backend) return { status: "unknown" };
      try {
        const result = (await call(
          backend,
          `/web/jobs/${encodeURIComponent(id)}`,
        )) as { status?: unknown };
        return {
          status:
            result.status === "running" ||
            result.status === "done" ||
            result.status === "error"
              ? result.status
              : "unknown",
        };
      } catch {
        return { status: "unknown" };
      }
    },
    status() {
      return backends.map((b) => ({
        name: b.name,
        coolingUntil: coolingUntil.get(b.name) ?? 0,
      }));
    },
  };
}
