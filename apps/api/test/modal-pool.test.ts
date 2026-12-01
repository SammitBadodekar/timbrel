import { describe, expect, test } from "bun:test";
import {
  createModalPool,
  parseModalBackends,
  type ModalBackend,
} from "../src/modal-pool";
import { loadEnv } from "../src/env";

const backends: ModalBackend[] = ["a", "b", "c"].map((name) => ({
  name,
  url: `https://${name}.modal.run`,
  key: `wk-${name}`,
  secret: `ws-${name}`,
}));
const input = {
  separationId: "sep",
  inputKey: "uploads/u/s/source",
  stems: ["vocals" as const],
  outputPrefix: "separations/s/sep",
  callbackUrl: "https://api.example/internal/modal/sep",
};

function fakeFetch(
  handler: (host: string, init?: RequestInit) => Response | Error,
) {
  const calls: { host: string; path: string; key: string | null }[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    const parsed = new URL(url);
    const host = parsed.hostname.split(".")[0]!;
    calls.push({
      host,
      path: parsed.pathname,
      key: new Headers(init?.headers).get("Modal-Key"),
    });
    const result = handler(host, init);
    if (result instanceof Error) throw result;
    return result;
  };
  return { fetch, calls };
}
const ok = (body: unknown) => Response.json(body);

describe("modal pool", () => {
  test("rotates submissions and tags call ids with their workspace", async () => {
    const { fetch, calls } = fakeFetch((host) => ok({ callId: `fc-${host}` }));
    const pool = createModalPool(backends, { fetch });
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push((await pool.start(input)).callId);
    expect(ids).toEqual(["a:fc-a", "b:fc-b", "c:fc-c", "a:fc-a"]);
    expect(calls.map((c) => c.key)).toEqual(["wk-a", "wk-b", "wk-c", "wk-a"]);
  });

  test("fails over on refusal and cools the refusing workspace", async () => {
    let clock = 0;
    const { fetch, calls } = fakeFetch((host) =>
      host === "a"
        ? new Response("limit", { status: 503 })
        : ok({ callId: `fc-${host}` }),
    );
    const pool = createModalPool(backends, {
      fetch,
      now: () => clock,
      cooldownMs: 1000,
    });
    expect((await pool.start(input)).callId).toBe("b:fc-b");
    // Next rotation starts at b; a stays cooling and is skipped entirely.
    calls.length = 0;
    await pool.start(input);
    await pool.start(input);
    expect(calls.map((c) => c.host)).toEqual(["b", "c"]);
    expect(pool.status().find((s) => s.name === "a")!.coolingUntil).toBe(1000);
    clock = 2000;
    calls.length = 0;
    await pool.start(input); // rotation index is back at a, cooldown over
    expect(calls[0]!.host).toBe("a");
  });

  test("connection failures fail over; timeouts and client errors do not", async () => {
    const refused = fakeFetch((host) =>
      host === "a" ? new TypeError("connection refused") : ok({ callId: "fc" }),
    );
    expect(
      (await createModalPool(backends, { fetch: refused.fetch }).start(input))
        .callId,
    ).toBe("b:fc");

    const timeout = new Error("timed out");
    timeout.name = "TimeoutError";
    const slow = fakeFetch(() => timeout);
    await expect(
      createModalPool(backends, { fetch: slow.fetch }).start(input),
    ).rejects.toThrow("timed out");
    expect(slow.calls).toHaveLength(1);

    const invalid = fakeFetch(() => new Response("bad", { status: 400 }));
    await expect(
      createModalPool(backends, { fetch: invalid.fetch }).start(input),
    ).rejects.toThrow("400");
    expect(invalid.calls).toHaveLength(1);
  });

  test("an exhausted pool still tries every workspace before failing", async () => {
    const { fetch, calls } = fakeFetch(
      () => new Response("no", { status: 402 }),
    );
    const pool = createModalPool(backends, { fetch });
    await expect(pool.start(input)).rejects.toThrow("refused");
    await expect(pool.start(input)).rejects.toThrow("refused");
    expect(calls).toHaveLength(6);
  });

  test("polls go to the workspace that ran the job", async () => {
    const { fetch, calls } = fakeFetch((host) =>
      ok({ status: host === "b" ? "done" : "running" }),
    );
    const pool = createModalPool(backends, { fetch });
    expect(await pool.poll("b:fc-1")).toEqual({ status: "done" });
    expect(calls[0]).toEqual({
      host: "b",
      path: "/web/jobs/fc-1",
      key: "wk-b",
    });
    expect(await pool.poll("legacy-id")).toEqual({ status: "running" });
    expect(calls[1]!.host).toBe("a");
    expect(await pool.poll("gone:fc")).toEqual({ status: "unknown" });
  });

  test("cancel goes to the owning workspace and is best effort", async () => {
    let fail = false;
    const { fetch, calls } = fakeFetch(() =>
      fail ? new Response("gone", { status: 404 }) : ok({ ok: true }),
    );
    const pool = createModalPool(backends, { fetch });
    expect(await pool.cancel("b:fc-1")).toBe(true);
    expect(await pool.cancel("legacy-id")).toBe(true); // unprefixed → first
    expect(calls.map((c) => `${c.host}${c.path}`)).toEqual([
      "b/web/jobs/fc-1/cancel",
      "a/web/jobs/legacy-id/cancel",
    ]);
    const warn = console.warn;
    console.warn = () => {};
    try {
      fail = true;
      expect(await pool.cancel("c:fc-2")).toBe(false);
      expect(await pool.cancel("zzz:fc-3")).toBe(false); // unknown workspace
    } finally {
      console.warn = warn;
    }
    expect(calls).toHaveLength(3);
  });

  test("requeue cancels the stalled call, then resubmits elsewhere", async () => {
    let clock = 0;
    const { fetch, calls } = fakeFetch((host) => ok({ callId: `fc-${host}` }));
    const pool = createModalPool(backends, {
      fetch,
      now: () => clock,
      stallCooldownMs: 500,
    });
    const moved = await pool.requeue(input, "a:fc-old");
    expect(calls.map((c) => `${c.host}${c.path}`)).toEqual([
      "a/web/jobs/fc-old/cancel",
      "b/web/jobs",
    ]);
    expect(moved).toEqual({ callId: "b:fc-b" });
    // The stalled workspace cools briefly, then rejoins the rotation.
    expect(pool.status().find((s) => s.name === "a")!.coolingUntil).toBe(500);
  });

  test("requeue never resubmits when the old call may still run", async () => {
    const failing = fakeFetch((host, init) =>
      init?.method === "POST" && host === "a"
        ? new Response("no", { status: 503 })
        : ok({ callId: `fc-${host}` }),
    );
    expect(
      await createModalPool(backends, { fetch: failing.fetch }).requeue(
        input,
        "a:fc-old",
      ),
    ).toBeNull();
    expect(failing.calls).toHaveLength(1);

    const single = fakeFetch(() => ok({ callId: "fc" }));
    expect(
      await createModalPool(backends.slice(0, 1), {
        fetch: single.fetch,
      }).requeue(input, "a:fc-old"),
    ).toBeNull();
    expect(single.calls).toHaveLength(0);
  });

  test("requeue skips the stalled workspace even when it is the only ready one", async () => {
    const { fetch, calls } = fakeFetch((host, init) =>
      init?.body && host !== "a"
        ? new Response("limit", { status: 402 })
        : ok({ callId: `fc-${host}` }),
    );
    const pool = createModalPool(backends, { fetch });
    await expect(pool.requeue(input, "a:fc-old")).rejects.toThrow("refused");
    expect(calls.map((c) => c.host)).toEqual(["a", "b", "c"]);
  });

  test("parses MODAL_BACKENDS and keeps the single-workspace variables", () => {
    expect(
      parseModalBackends(undefined, {
        url: "https://x.modal.run",
        key: "k",
        secret: "s",
      }),
    ).toEqual([
      { name: "default", url: "https://x.modal.run", key: "k", secret: "s" },
    ]);
    expect(parseModalBackends("", { url: "", key: "", secret: "" })).toEqual(
      [],
    );
    expect(
      parseModalBackends(
        JSON.stringify(backends.map((b) => ({ ...b, url: b.url + "/" }))),
        {
          url: "",
          key: "",
          secret: "",
        },
      ).map((b) => b.url),
    ).toEqual(backends.map((b) => b.url));
    for (const bad of [
      "{}",
      "[]",
      "not json",
      JSON.stringify([{ ...backends[0], name: "A b" }]),
      JSON.stringify([backends[0], backends[0]]),
      JSON.stringify([{ ...backends[0], secret: "" }]),
      JSON.stringify([{ ...backends[0], url: "ftp://x" }]),
    ])
      expect(() =>
        parseModalBackends(bad, { url: "", key: "", secret: "" }),
      ).toThrow();
  });

  test("production env accepts MODAL_BACKENDS without the single-workspace variables", () => {
    const base = {
      NODE_ENV: "production",
      PUBLIC_URL: "https://timbrel.example",
      BETTER_AUTH_SECRET: "x".repeat(32),
      DATABASE_URL: "postgres://localhost/db",
      CALLBACK_SECRET: "secret",
      ...Object.fromEntries(
        [
          "RESEND_API_KEY",
          "DODO_API_KEY",
          "DODO_WEBHOOK_SECRET",
          "DODO_PRODUCT_MONTHLY",
          "DODO_PRODUCT_YEARLY",
          "R2_ACCOUNT_ID",
          "R2_ACCESS_KEY_ID",
          "R2_SECRET_ACCESS_KEY",
          "R2_BUCKET",
        ].map((k) => [k, "set"]),
      ),
    };
    const env = loadEnv({ ...base, MODAL_BACKENDS: JSON.stringify(backends) });
    expect(env.modalBackends.map((b) => b.name)).toEqual(["a", "b", "c"]);
    expect(() => loadEnv(base)).toThrow("MODAL_WEB_URL");
  });
});
