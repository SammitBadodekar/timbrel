import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { createHmac } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { Webhook } from "standardwebhooks";
import {
  creditsFor,
  songsFor,
  validateModalStems,
  STEM_PRESETS,
  type ModalCallback,
  type SongAnalysis,
} from "@timbrel/core";
import { createApp, type Dependencies } from "../src/app-factory";
import { connectDatabase, migrateDatabase } from "../src/db";
import {
  creditBalances,
  creditLedger,
  planGrants,
  songs,
  separations,
  subscriptions,
  user,
  purchases,
} from "../src/db/schema";
import { addMonths, allowanceWindow } from "../src/billing";
import { readFileSync } from "node:fs";
import {
  ANALYSIS_TIMEOUT_MS,
  REQUEUE_WINDOW_MS,
  STALL_MS,
  LOST_SUBMISSION_MS,
  StudioService,
  submissionsIdle,
} from "../src/service";
import { LiveUpdates } from "../src/live";
import { createAuth } from "../src/auth";
import { loadEnv } from "../src/env";
import { startPostgres } from "../scripts/temp-postgres";
let pg: Awaited<ReturnType<typeof startPostgres>>,
  connection: ReturnType<typeof connectDatabase>;
let deps: Dependencies,
  app: ReturnType<typeof createApp>,
  service: StudioService;
/** Holds Modal's answer back, like its intake waking up. */
let modalGate: Promise<void> | undefined;
let spawnFails = false,
  requeueResult: "move" | "stay" | "fail" = "move",
  pollStatus: "running" | "done" | "error" | "unknown" = "running";
let size = 100,
  mime = "audio/wav",
  lrclibCalls = 0;
const modalStarts: Parameters<Dependencies["modal"]["start"]>[0][] = [],
  requeues: string[] = [],
  deleted: string[] = [],
  checkouts: Parameters<Dependencies["payments"]["checkout"]>[0][] = [],
  businessEvents: [string, unknown][] = [],
  cancels: string[] = [];
let cancelFails = false;
/** R2 stand-in for objects the API reads (peaks.json) and stats (artwork). */
const objects = new Map<string, { body: string; size: number; type: string }>();
/** Pro allowance in these tests; production defaults to 150. */
const ALLOWANCE = 3;
const DAY = 86_400_000;
const callbackSecret = "test-callback-secret";
const webhookSecret = `whsec_${Buffer.from("test-dodo-webhook-secret-32-bytes!").toString("base64")}`;
const testUser = (id: string) => ({
  id,
  email: `${id}@example.test`,
  name: id,
  image: null,
});
beforeAll(async () => {
  pg = await startPostgres();
  await migrateDatabase(pg.url);
  connection = connectDatabase(pg.url);
  deps = {
    db: connection.db,
    publicUrl: "http://localhost:4100",
    callbackSecret,
    dodoWebhookSecret: webhookSecret,
    proProductIds: ["prod_yearly", "prod_monthly"],
    auth: {
      handler: async () => new Response("auth"),
      api: {
        getSession: async ({ headers }) => {
          const id = headers.get("x-test-user");
          return id === "alice" || id === "bob" ? { user: testUser(id) } : null;
        },
      },
    },
    storage: {
      presignPut: (key, type) => ({
        url: `https://r2.test/${key}?put=900`,
        headers: { "Content-Type": type },
      }),
      presignGet: (key) => `https://r2.test/${key}?get=3600`,
      stat: async (key) => {
        if (key.endsWith("/source")) return { size, type: mime };
        const object = objects.get(key);
        if (!object) throw new Error("NoSuchKey");
        return { size: object.size, type: object.type };
      },
      read: async (key) => {
        const object = objects.get(key);
        if (!object) throw new Error("NoSuchKey");
        return object.body;
      },
      put: async () => {},
      deletePrefix: async (prefix) => {
        deleted.push(prefix);
      },
    },
    modal: {
      start: async (input) => {
        modalStarts.push(input);
        await modalGate;
        if (spawnFails) throw new Error("mock Modal failure");
        return { callId: `call-${input.separationId}` };
      },
      poll: async () => ({ status: pollStatus }),
      cancel: async (callId) => {
        cancels.push(callId);
        if (cancelFails) throw new Error("Modal down");
        return true;
      },
      requeue: async (input, previous) => {
        requeues.push(previous);
        if (requeueResult === "fail") throw new Error("pool exhausted");
        return requeueResult === "stay"
          ? null
          : { callId: `moved-${requeues.length}-${input.separationId}` };
      },
    },
    payments: {
      checkout: async (input) => {
        checkouts.push(input);
        return `https://checkout.test/${input.user.id}/${input.period}`;
      },
      portal: async ({ customerId }) => `https://portal.test/${customerId}`,
    },
    events: {
      checkoutCreated: (info) => businessEvents.push(["checkout", info]),
      subscriptionChanged: (info) =>
        businessEvents.push(["subscription", info]),
      userSignedUp: (info) => businessEvents.push(["signup", info]),
    },
    monthlyAllowance: ALLOWANCE,
    fetch: async () => {
      lrclibCalls++;
      return Response.json({
        syncedLyrics: "[00:01.20]Hello\n[00:02.00]World",
      });
    },
  };
  app = createApp(deps);
  service = new StudioService(deps);
}, 30_000);
afterAll(async () => {
  await connection?.client.end();
  pg?.stop();
});
beforeEach(async () => {
  await submissionsIdle();
  await connection.db.execute(
    sql`TRUNCATE projects, separations, songs, purchases, credit_ledger, credit_balances, session, account, verification, "user" CASCADE`,
  );
  await connection.db.insert(user).values([testUser("alice"), testUser("bob")]);
  // Alice is on Pro (monthly, started 10 days ago); Bob is on the free tier.
  await subscribe("alice");
  spawnFails = false;
  requeueResult = "move";
  requeues.length = 0;
  pollStatus = "running";
  size = 100;
  mime = "audio/wav";
  lrclibCalls = 0;
  modalStarts.length = 0;
  deleted.length = 0;
  checkouts.length = 0;
  businessEvents.length = 0;
  cancels.length = 0;
  cancelFails = false;
  objects.clear();
});
async function subscribe(
  userId: string,
  overrides: Partial<typeof subscriptions.$inferInsert> = {},
) {
  await connection.db.insert(subscriptions).values({
    id: `sub_${userId}`,
    userId,
    customerId: `cus_${userId}`,
    productId: "prod_monthly",
    period: "monthly",
    status: "active",
    startedAt: new Date(Date.now() - 10 * DAY),
    currentPeriodEnd: new Date(Date.now() + 20 * DAY),
    eventAt: new Date(Date.now() - 10 * DAY),
    ...overrides,
  });
}
/** Pro songs used in the user's current allowance month. */
async function used(userId = "alice") {
  const ent = await service.billing.entitlement(userId);
  if (!ent) return 0;
  return service.billing.proUsage(
    userId,
    allowanceWindow(ent.anchor, new Date()).start,
  );
}
async function request(
  path: string,
  method = "GET",
  body?: unknown,
  userId = "alice",
  headers: Record<string, string> = {},
) {
  return app.handle(
    new Request(`http://localhost:4100/api${path}`, {
      method,
      headers: {
        ...(userId ? { "x-test-user": userId } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      body:
        body === undefined
          ? undefined
          : typeof body === "string"
            ? body
            : JSON.stringify(body),
    }),
  );
}
async function upload(userId = "alice") {
  const response = await request(
    "/songs",
    "POST",
    {
      title: "Test song",
      artist: "Test artist",
      filename: "fixture.wav",
      size: 100,
      mime: "audio/wav",
      durationSec: 120,
    },
    userId,
  );
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(
    (
      await request(
        `/songs/${result.song.id}/uploaded`,
        "POST",
        undefined,
        userId,
      )
    ).status,
  ).toBe(200);
  return result.song.id as string;
}
async function start(id: string) {
  const response = await request(`/songs/${id}/separations`, "POST", {
    stems: ["vocals"],
  });
  expect(response.status).toBe(200);
  await submissionsIdle();
  return (await response.json()).separation.id as string;
}
function signedCallback(
  id: string,
  event: ModalCallback,
  timestamp = Math.floor(Date.now() / 1000),
) {
  const raw = JSON.stringify(event, null, 2),
    ts = String(timestamp);
  return request(`/internal/modal/${id}`, "POST", raw, "", {
    "X-Timbrel-Timestamp": ts,
    "X-Timbrel-Signature": `sha256=${createHmac("sha256", callbackSecret).update(`${ts}.${raw}`).digest("hex")}`,
  });
}
/** A done callback that carries the full analysis (no analysisPending). */
const done: Extract<ModalCallback, { type: "done" }> & {
  analysis: SongAnalysis;
} = {
  type: "done",
  result: {
    version: 1,
    model: "mega",
    durationSec: 119.5,
    sampleRate: 44100,
    mixGain: 1,
    stems: ["vocals", "other"],
    processingSeconds: 4,
  },
  analysis: {
    version: 1,
    bpm: 120,
    key: "A minor",
    beatTimes: [0, 0.5],
    downbeatTimes: [0],
    chords: [{ startSec: 0, endSec: 1, label: "Am" }],
    sections: [{ startSec: 0, endSec: 119.5, label: "A" }],
  },
};
describe("allowance and separation concurrency (real Postgres)", () => {
  test("concurrent double separation of one song starts exactly one job", async () => {
    const id = await upload();
    const responses = await Promise.all([
      request(`/songs/${id}/separations`, "POST", { stems: ["vocals"] }),
      request(`/songs/${id}/separations`, "POST", { stems: ["vocals"] }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await used()).toBe(1);
    expect(modalStarts).toHaveLength(1);
    expect(await connection.db.select().from(separations)).toHaveLength(1);
  });
  test("7–12 stems count as 2; concurrent starts can't overspend the last song", async () => {
    const [big, b, c] = await Promise.all([upload(), upload(), upload()]);
    const drummer = STEM_PRESETS.find((preset) => preset.id === "drummer")!;
    expect(drummer.stems).toHaveLength(9);
    const first = await request(`/songs/${big}/separations`, "POST", {
      stems: drummer.stems,
    });
    expect(first.status).toBe(200);
    expect((await first.json()).separation.credits).toBe(2);
    expect(await used()).toBe(2); // one song left of 3
    const responses = await Promise.all(
      [b, c].map((id) =>
        request(`/songs/${id}/separations`, "POST", { stems: ["vocals"] }),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 402]);
    expect(await responses.find((r) => r.status === 402)!.json()).toEqual({
      error: "allowance_exhausted",
    });
    expect(await used()).toBe(3);
    await submissionsIdle();
    expect(modalStarts).toHaveLength(2);
  });
  test("the response doesn't wait for Modal; cancel meanwhile stops the job", async () => {
    const id = await upload();
    let answer!: () => void;
    modalGate = new Promise((resolve) => (answer = resolve));
    try {
      const response = await request(`/songs/${id}/separations`, "POST", {
        stems: ["vocals"],
      });
      expect(response.status).toBe(200);
      const { separation } = await response.json();
      expect(separation.status).toBe("queued");
      // Still being handed over: the sweeper must leave it alone.
      await connection.db
        .update(separations)
        .set({ createdAt: new Date(Date.now() - LOST_SUBMISSION_MS - 1000) });
      await service.sweep();
      expect((await connection.db.select().from(separations))[0]!.status).toBe("queued");
      expect(
        (await request(`/songs/${id}/separations/cancel`, "POST")).status,
      ).toBe(200);
      expect(cancels).toEqual([]);
      answer();
      await submissionsIdle();
      expect(cancels).toEqual([`call-${separation.id}`]);
      expect(await used()).toBe(0);
    } finally {
      answer();
      modalGate = undefined;
    }
  });
  test("a job whose hand-over was lost in a restart fails and gives the song back", async () => {
    const id = await upload();
    await start(id);
    await connection.db.update(separations).set({ modalCallId: null });
    await service.sweep();
    expect((await connection.db.select().from(separations))[0]!.status).toBe("queued");
    await connection.db
      .update(separations)
      .set({ createdAt: new Date(Date.now() - LOST_SUBMISSION_MS - 1000) });
    await service.sweep();
    expect((await connection.db.select().from(separations))[0]!.status).toBe("error");
    expect(await used()).toBe(0);
  });
  test("Modal spawn failure marks error and gives the song back", async () => {
    const id = await upload();
    spawnFails = true;
    expect(
      (await request(`/songs/${id}/separations`, "POST", { stems: ["vocals"] }))
        .status,
    ).toBe(200);
    await submissionsIdle();
    expect(await used()).toBe(0);
    expect((await connection.db.select().from(separations))[0]!.status).toBe(
      "error",
    );
    expect((await connection.db.select().from(songs))[0]!.status).toBe(
      "failed",
    );
  });
  test("stem overlap validation and shared song counting", async () => {
    for (const invalid of [
      [],
      ["vocals", "lead-vocal"],
      ["bass", "bass"],
      ["other"],
      ["unknown"],
    ])
      expect(() => validateModalStems(invalid)).toThrow();
    expect(validateModalStems(["electric-guitar", "acoustic-guitar"])).toEqual([
      "acoustic-guitar",
      "electric-guitar",
    ]);
    expect(Array.from({ length: 12 }, (_, i) => songsFor(i + 1))).toEqual([
      1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2,
    ]);
    expect(songsFor).toBe(creditsFor);
    for (const n of [0, 13, 1.5]) expect(() => songsFor(n)).toThrow();
    const id = await upload();
    expect(
      (
        await request(`/songs/${id}/separations`, "POST", {
          stems: ["vocals", "lead-vocal"],
        })
      ).status,
    ).toBe(400);
    expect(await used()).toBe(0);
  });
});
describe("signed Modal callbacks", () => {
  test("a failed job gives its song back; duplicate errors and a late done are no-ops", async () => {
    const id = await upload(),
      sep = await start(id);
    expect(await used()).toBe(1);
    expect(
      (
        await Promise.all([
          signedCallback(sep, { type: "error", message: "GPU failed" }),
          signedCallback(sep, { type: "error", message: "GPU failed" }),
        ])
      ).map((r) => r.status),
    ).toEqual([200, 200]);
    expect(await used()).toBe(0);
    expect((await signedCallback(sep, done)).status).toBe(200);
    expect((await connection.db.select().from(separations))[0]!.status).toBe(
      "error",
    );
    expect(await used()).toBe(0);
  });
  test("legacy credit-pack jobs still refund their credits exactly once", async () => {
    const id = await upload(),
      sep = crypto.randomUUID();
    await connection.db
      .insert(creditBalances)
      .values({ userId: "alice", balance: 0 });
    await connection.db.insert(separations).values({
      id: sep,
      songId: id,
      stems: ["vocals"],
      credits: 1,
      plan: "credits",
    });
    expect(
      (
        await Promise.all([
          signedCallback(sep, { type: "error", message: "GPU failed" }),
          signedCallback(sep, { type: "error", message: "GPU failed" }),
        ])
      ).map((r) => r.status),
    ).toEqual([200, 200]);
    const [balance] = await connection.db
      .select()
      .from(creditBalances)
      .where(eq(creditBalances.userId, "alice"));
    expect(balance!.balance).toBe(1);
    expect(
      await connection.db
        .select()
        .from(creditLedger)
        .where(
          and(eq(creditLedger.reason, "refund"), eq(creditLedger.ref, sep)),
        ),
    ).toHaveLength(1);
    expect(await used()).toBe(0); // credit jobs never touch the Pro allowance
  });
  test("bad HMAC and stale timestamp are rejected", async () => {
    const id = await upload(),
      sep = await start(id);
    expect(
      (
        await request(
          `/internal/modal/${sep}`,
          "POST",
          { type: "error", message: "fake" },
          "",
          {
            "X-Timbrel-Timestamp": String(Math.floor(Date.now() / 1000)),
            "X-Timbrel-Signature": `sha256=${"0".repeat(64)}`,
          },
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await signedCallback(
          sep,
          { type: "error", message: "stale" },
          Math.floor(Date.now() / 1000) - 301,
        )
      ).status,
    ).toBe(401);
    expect(await used()).toBe(1);
  });
  test("progress and done persist contract and signed layout; terminal progress ignored", async () => {
    const id = await upload(),
      sep = await start(id);
    // The GPU job uploads peaks.json before its done callback.
    const peaks = JSON.stringify({
      version: 1,
      buckets: 4,
      durationSec: 119.5,
      stems: { vocals: [0.6, 0.6, 0.6, 0.6], other: [0.2, 0.2, 0.2, 0.2] },
    });
    objects.set(`separations/${id}/${sep}/peaks.json`, {
      body: peaks,
      size: peaks.length,
      type: "application/json",
    });
    expect(
      (await (await request(`/songs/${id}`)).json()).song.stemEnergy,
    ).toBeNull();
    expect(modalStarts[0]).toEqual({
      separationId: sep,
      inputKey: `uploads/alice/${id}/source`,
      stems: ["vocals"],
      outputPrefix: `separations/${id}/${sep}`,
      callbackUrl: `http://localhost:4100/api/internal/modal/${sep}`,
    });
    expect(
      (
        await signedCallback(sep, {
          type: "progress",
          stage: "analysing",
          progress: 0.8,
          message: "Analysing",
        })
      ).status,
    ).toBe(200);
    expect((await signedCallback(sep, done)).status).toBe(200);
    expect(
      (
        await signedCallback(sep, {
          type: "progress",
          stage: "downloading",
          progress: 0.1,
          message: "late",
        })
      ).status,
    ).toBe(200);
    const detail = await (await request(`/songs/${id}`)).json();
    expect(detail.song.status).toBe("ready");
    expect(detail.song.job.status).toBe("done");
    expect(detail.song.job.progress).toBe(1);
    expect(detail.song.durationSec).toBe(119.5);
    expect(detail.song.bpm).toBe(120);
    expect(detail.song.stems).toEqual(["vocals", "other"]);
    expect(detail.analysis).toEqual(done.analysis);
    expect(detail.result).toEqual(done.result);
    expect(detail.files.peaks).toBe(
      `https://r2.test/separations/${id}/${sep}/peaks.json?get=3600`,
    );
    expect(detail.files.stems.other.flac).toBe(
      `https://r2.test/separations/${id}/${sep}/flac/other.flac?get=3600`,
    );
    // Shares of RMS energy from the peaks: 0.6 : 0.2 → 0.75 / 0.25.
    expect(detail.song.stemEnergy).toEqual({ vocals: 0.75, other: 0.25 });
    const [listed] = (await (await request("/songs")).json()).songs;
    expect(listed.stemEnergy).toEqual({ vocals: 0.75, other: 0.25 });
    expect(listed.bpm).toBe(120);
    expect(listed.key).toBe("A minor");
    expect(await used()).toBe(1);
  });
  test("an unreadable peaks.json leaves stemEnergy null but still completes", async () => {
    const id = await upload(),
      sep = await start(id);
    objects.set(`separations/${id}/${sep}/peaks.json`, {
      body: "{not json",
      size: 9,
      type: "application/json",
    });
    const warn = console.warn;
    console.warn = () => {};
    try {
      expect((await signedCallback(sep, done)).status).toBe(200);
    } finally {
      console.warn = warn;
    }
    const detail = await (await request(`/songs/${id}`)).json();
    expect(detail.song.status).toBe("ready");
    expect(detail.song.stemEnergy).toBeNull();
  });
});
function signedWebhook(raw: string, webhookId = crypto.randomUUID()) {
  const now = new Date();
  return request("/webhooks/dodo", "POST", raw, "", {
    "webhook-id": webhookId,
    "webhook-timestamp": String(Math.floor(now.getTime() / 1000)),
    "webhook-signature": new Webhook(webhookSecret).sign(webhookId, now, raw),
  });
}
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
/** A Dodo `subscription.*` webhook body (only the fields billing reads, plus noise). */
function subscriptionEvent(
  type: string,
  data: Record<string, unknown> = {},
  timestamp = iso(0),
) {
  return JSON.stringify({
    business_id: "bus_test",
    type,
    timestamp,
    data: {
      subscription_id: "sub_bob",
      status: "active",
      product_id: "prod_yearly",
      customer: { customer_id: "cus_bob", email: "bob@example.test", name: "" },
      metadata: { userId: "bob", period: "yearly" },
      created_at: iso(-5 * DAY),
      previous_billing_date: iso(-5 * DAY),
      next_billing_date: iso(360 * DAY),
      cancel_at_next_billing_date: false,
      payment_frequency_interval: "Year",
      subscription_period_interval: "Year",
      quantity: 1,
      ...data,
    },
  });
}
async function plan(userId = "alice") {
  const response = await request("/me", "GET", undefined, userId);
  expect(response.status).toBe(200);
  return (await response.json()).plan;
}
describe("cancel a separation", () => {
  const cancel = (id: string, userId = "alice") =>
    request(`/songs/${id}/separations/cancel`, "POST", undefined, userId);
  test("queued job: cancels the Modal call and gives the Pro song back", async () => {
    const id = await upload(),
      sep = await start(id);
    expect(await used()).toBe(1);
    const response = await cancel(id);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.separation).toMatchObject({
      id: sep,
      status: "error",
      errorCode: "canceled",
      message: "Canceled",
    });
    expect(body.plan).toMatchObject({ tier: "pro", usage: { fraction: 0 } });
    expect(cancels).toEqual([`call-${sep}`]);
    expect(await used()).toBe(0);
    const song = (await (await request(`/songs/${id}`)).json()).song;
    expect(song.status).toBe("uploaded");
    expect(song.job).toMatchObject({ id: sep, errorCode: "canceled" });
  });
  test("running job on a ready song: back to ready, and the free song comes back", async () => {
    const id = await upload("bob");
    const first = await request(
      `/songs/${id}/separations`,
      "POST",
      { stems: ["vocals"] },
      "bob",
    );
    const sep = (await first.json()).separation.id;
    await signedCallback(sep, {
      type: "progress",
      stage: "separating",
      progress: 0.4,
      message: "Separating",
    });
    expect((await plan("bob")).freeSongAvailable).toBe(false);
    const response = await cancel(id, "bob");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.plan).toMatchObject({
      tier: "free",
      freeSongAvailable: true,
      usage: { fraction: 0, level: "plenty" },
    });
    // Re-split after an earlier success: cancelling restores "ready".
    const again = await request(
      `/songs/${id}/separations`,
      "POST",
      { stems: ["vocals"] },
      "bob",
    );
    const second = (await again.json()).separation.id;
    await signedCallback(second, done);
    await subscribe("bob");
    const third = await request(
      `/songs/${id}/separations`,
      "POST",
      { stems: ["drums"] },
      "bob",
    );
    expect(third.status).toBe(200);
    expect((await cancel(id, "bob")).status).toBe(200);
    expect(
      (await (await request(`/songs/${id}`, "GET", undefined, "bob")).json())
        .song.status,
    ).toBe("ready");
  });
  test("a late done callback can't resurrect a canceled job or charge for it", async () => {
    const id = await upload(),
      sep = await start(id);
    expect((await cancel(id)).status).toBe(200);
    expect((await signedCallback(sep, done)).status).toBe(200);
    expect(
      (
        await signedCallback(sep, {
          type: "progress",
          stage: "uploading",
          progress: 0.9,
          message: "late",
        })
      ).status,
    ).toBe(200);
    const [row] = await connection.db
      .select()
      .from(separations)
      .where(eq(separations.id, sep));
    expect(row).toMatchObject({
      status: "error",
      errorCode: "canceled",
      result: null,
    });
    const detail = await (await request(`/songs/${id}`)).json();
    expect(detail.song.status).toBe("uploaded");
    expect(detail.result).toBeNull();
    expect(await used()).toBe(0);
  });
  test("cancel racing a done callback: exactly one wins", async () => {
    const id = await upload(),
      sep = await start(id);
    const [cancelled, finished] = await Promise.all([
      cancel(id),
      signedCallback(sep, done),
    ]);
    expect(finished.status).toBe(200);
    const [row] = await connection.db
      .select()
      .from(separations)
      .where(eq(separations.id, sep));
    if (cancelled.status === 200) {
      expect(row!.status).toBe("error");
      expect(await used()).toBe(0);
    } else {
      expect(cancelled.status).toBe(409);
      expect(row!.status).toBe("done");
      expect(await used()).toBe(1);
    }
  });
  test("409 when nothing is running (finished, failed or already canceled); 404 for others", async () => {
    const id = await upload();
    const none = await cancel(id);
    expect(none.status).toBe(409);
    expect(await none.json()).toEqual({ error: "not_cancelable" });
    const sep = await start(id);
    expect((await cancel(id)).status).toBe(200);
    expect((await cancel(id)).status).toBe(409); // idempotent
    const next = await start(id);
    await signedCallback(next, done);
    expect((await cancel(id)).status).toBe(409);
    expect(await used()).toBe(1);
    expect(cancels).toEqual([`call-${sep}`]);
    expect((await cancel(id, "bob")).status).toBe(404);
    expect((await cancel(crypto.randomUUID())).status).toBe(404);
    expect(
      (await request(`/songs/${id}/separations/cancel`, "POST", undefined, ""))
        .status,
    ).toBe(401);
  });
  test("Modal cancel failing still cancels; legacy credit jobs refund", async () => {
    const id = await upload(),
      sep = crypto.randomUUID();
    await connection.db
      .insert(creditBalances)
      .values({ userId: "alice", balance: 0 });
    await connection.db.insert(separations).values({
      id: sep,
      songId: id,
      stems: ["vocals"],
      credits: 1,
      plan: "credits",
      modalCallId: "call-legacy",
    });
    cancelFails = true;
    const warn = console.warn;
    console.warn = () => {};
    try {
      expect((await cancel(id)).status).toBe(200);
    } finally {
      console.warn = warn;
    }
    expect(cancels).toEqual(["call-legacy"]);
    const [balance] = await connection.db
      .select()
      .from(creditBalances)
      .where(eq(creditBalances.userId, "alice"));
    expect(balance!.balance).toBe(1);
  });
});
describe("Dodo subscription webhooks", () => {
  test("each delivery notifies once; a retried webhook-id does not", async () => {
    const raw = subscriptionEvent("subscription.active"),
      once = crypto.randomUUID();
    expect((await signedWebhook(raw, once)).status).toBe(200);
    expect((await signedWebhook(raw, once)).status).toBe(200);
    expect(businessEvents).toEqual([
      [
        "subscription",
        {
          type: "subscription.active",
          status: "active",
          userId: "bob",
          email: expect.any(String),
          period: "yearly",
          subscriptionId: "sub_bob",
        },
      ],
    ]);
  });
  test("active → Pro; replays (also concurrent) are idempotent", async () => {
    expect((await plan("bob")).tier).toBe("free");
    const raw = subscriptionEvent("subscription.active");
    expect((await signedWebhook(raw)).status).toBe(200);
    const results = await Promise.all([signedWebhook(raw), signedWebhook(raw)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    const rows = await connection.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, "bob"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      customerId: "cus_bob",
      period: "yearly",
      status: "active",
    });
    const state = await plan("bob");
    expect(state).toMatchObject({
      tier: "pro",
      period: "yearly",
      status: "active",
      usage: { fraction: 0, level: "plenty" },
      freeSongAvailable: false,
    });
    // Yearly still refills monthly, one month after the subscription start.
    const start = new Date(rows[0]!.startedAt);
    expect(state.refillsAt).toBe(
      allowanceWindow(start, new Date()).end.toISOString(),
    );
    expect(new Date(state.refillsAt).getTime() - Date.now()).toBeLessThan(
      27 * DAY,
    );
    expect(state.periodEndsAt).toBe(rows[0]!.currentPeriodEnd.toISOString());
  });
  test("renewed, then a delayed older event: the newest snapshot wins", async () => {
    await signedWebhook(
      subscriptionEvent(
        "subscription.renewed",
        { next_billing_date: iso(700 * DAY), payment_id: "pay_2" },
        iso(0),
      ),
    );
    await signedWebhook(
      subscriptionEvent(
        "subscription.on_hold",
        { status: "on_hold" },
        iso(-60_000),
      ),
    );
    const [row] = await connection.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.id, "sub_bob"));
    expect(row!.status).toBe("active");
    expect(row!.currentPeriodEnd.getTime()).toBeGreaterThan(
      Date.now() + 699 * DAY,
    );
  });
  test("cancel at period end keeps Pro until it ends, then expired → Free", async () => {
    await signedWebhook(
      subscriptionEvent("subscription.active", {}, iso(-3000)),
    );
    await signedWebhook(
      subscriptionEvent(
        "subscription.updated",
        { cancel_at_next_billing_date: true, next_billing_date: iso(10 * DAY) },
        iso(-2000),
      ),
    );
    let state = await plan("bob");
    expect(state).toMatchObject({ tier: "pro", status: "canceling" });
    expect(state.periodEndsAt).toBe(new Date(state.periodEndsAt).toISOString());
    // Ends before the next refill, so there is no refill date to show.
    expect(state.refillsAt).toBeNull();
    await signedWebhook(
      subscriptionEvent(
        "subscription.cancelled",
        {
          status: "cancelled",
          cancel_at_next_billing_date: true,
          next_billing_date: iso(10 * DAY),
        },
        iso(-1000),
      ),
    );
    state = await plan("bob");
    expect(state).toMatchObject({ tier: "pro", status: "canceling" });
    const song = await upload("bob");
    expect(
      (
        await request(
          `/songs/${song}/separations`,
          "POST",
          { stems: ["vocals"] },
          "bob",
        )
      ).status,
    ).toBe(200);
    await signedWebhook(
      subscriptionEvent(
        "subscription.expired",
        { status: "expired", next_billing_date: iso(-1000) },
        iso(0),
      ),
    );
    state = await plan("bob");
    expect(state).toMatchObject({
      tier: "free",
      period: null,
      status: null,
      freeSongAvailable: false, // the Pro split used it up
    });
    const next = await upload("bob");
    const refused = await request(
      `/songs/${next}/separations`,
      "POST",
      { stems: ["vocals"] },
      "bob",
    );
    expect(refused.status).toBe(402);
    expect(await refused.json()).toEqual({ error: "plan_required" });
  });
  test("past_due keeps working; on_hold shows past_due and blocks splits", async () => {
    await signedWebhook(
      subscriptionEvent(
        "subscription.past_due",
        { status: "past_due" },
        iso(-1000),
      ),
    );
    expect(await plan("bob")).toMatchObject({
      tier: "pro",
      status: "past_due",
    });
    const song = await upload("bob");
    expect(
      (
        await request(
          `/songs/${song}/separations`,
          "POST",
          { stems: ["vocals"] },
          "bob",
        )
      ).status,
    ).toBe(200);
    await signedWebhook(
      subscriptionEvent("subscription.on_hold", { status: "on_hold" }, iso(0)),
    );
    expect(await plan("bob")).toMatchObject({
      tier: "pro",
      status: "past_due",
      usage: { level: "out" },
    });
    const other = await upload("bob");
    const refused = await request(
      `/songs/${other}/separations`,
      "POST",
      { stems: ["vocals"] },
      "bob",
    );
    expect(refused.status).toBe(402);
    expect(await refused.json()).toEqual({ error: "plan_required" });
  });
  test("failed first payment gives nothing; user found by email without metadata", async () => {
    await signedWebhook(
      subscriptionEvent("subscription.failed", {
        status: "failed",
        metadata: {},
      }),
    );
    const [row] = await connection.db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.id, "sub_bob"));
    expect(row!.userId).toBe("bob");
    expect((await plan("bob")).tier).toBe("free");
  });
  test("another app's subscription never grants Pro, even for a matching email", async () => {
    const response = await signedWebhook(
      subscriptionEvent("subscription.active", {
        subscription_id: "sub_other_app",
        product_id: "prod_other_app",
        metadata: {},
      }),
    );
    expect(await response.json()).toEqual({
      ok: true,
      ignored: "other_product",
    });
    expect(
      await connection.db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.id, "sub_other_app")),
    ).toHaveLength(0);
    expect((await plan("bob")).tier).toBe("free");
    expect(businessEvents).toHaveLength(0);
  });
  test("a stored subscription keeps updating after its product is replaced", async () => {
    await signedWebhook(
      subscriptionEvent("subscription.active", {}, iso(-1000)),
    );
    await signedWebhook(
      subscriptionEvent("subscription.expired", {
        status: "expired",
        product_id: "prod_retired",
      }),
    );
    expect((await plan("bob")).tier).toBe("free");
  });
  test("unknown users and other event types are acknowledged and ignored", async () => {
    const warn = console.warn;
    console.warn = () => {};
    try {
      const unknown = await signedWebhook(
        subscriptionEvent("subscription.active", {
          subscription_id: "sub_ghost",
          metadata: { userId: "ghost" },
          customer: { customer_id: "cus_ghost", email: "ghost@example.test" },
        }),
      );
      expect(unknown.status).toBe(200);
    } finally {
      console.warn = warn;
    }
    // A subscription's own payment.succeeded (no packId) is a no-op.
    const payment = await signedWebhook(
      JSON.stringify({
        type: "payment.succeeded",
        data: {
          payment_id: "pay_sub",
          total_amount: 2499,
          metadata: { userId: "bob", period: "yearly" },
        },
      }),
    );
    expect(payment.status).toBe(200);
    expect(
      (
        await signedWebhook(
          JSON.stringify({ type: "refund.succeeded", data: {} }),
        )
      ).status,
    ).toBe(200);
    expect(await connection.db.select().from(purchases)).toHaveLength(0);
    expect(
      await connection.db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.id, "sub_ghost")),
    ).toHaveLength(0);
  });
  test("invalid signature or payload changes nothing", async () => {
    expect(
      (
        await request(
          "/webhooks/dodo",
          "POST",
          subscriptionEvent("subscription.active"),
          "",
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await signedWebhook(
          JSON.stringify({
            type: "subscription.active",
            data: { status: "active" },
          }),
        )
      ).status,
    ).toBe(400);
    expect((await plan("bob")).tier).toBe("free");
  });
  test("a late credit-pack payment becomes Pro time exactly once", async () => {
    const raw = JSON.stringify({
      type: "payment.succeeded",
      data: {
        payment_id: "pay_pack",
        total_amount: 1200,
        metadata: { userId: "bob", packId: "practice" },
      },
    });
    const results = await Promise.all([
      signedWebhook(raw),
      signedWebhook(raw),
      signedWebhook(raw),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await connection.db.select().from(purchases)).toHaveLength(1);
    const [grant] = await connection.db
      .select()
      .from(planGrants)
      .where(eq(planGrants.userId, "bob"));
    // 30 credits → 3 months.
    const months =
      (grant!.endsAt.getUTCFullYear() - grant!.startedAt.getUTCFullYear()) *
        12 +
      grant!.endsAt.getUTCMonth() -
      grant!.startedAt.getUTCMonth();
    expect(months).toBe(3);
    expect(await plan("bob")).toMatchObject({
      tier: "pro",
      period: null,
      status: "canceling",
      periodEndsAt: grant!.endsAt.toISOString(),
    });
  });
});
describe("billing endpoints", () => {
  test("/me returns user, plan and features only", async () => {
    const body = await (await request("/me")).json();
    expect(Object.keys(body).sort()).toEqual(["features", "plan", "user"]);
    expect(body.plan).toMatchObject({
      tier: "pro",
      period: "monthly",
      status: "active",
      freeSongAvailable: false,
    });
  });
  test("checkout creates a subscription checkout with the pending split", async () => {
    const song = await upload("bob");
    const response = await request(
      "/billing/checkout",
      "POST",
      {
        period: "yearly",
        pendingSongId: song,
        pendingStems: ["drums", "vocals"],
      },
      "bob",
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      url: "https://checkout.test/bob/yearly",
    });
    expect(checkouts).toEqual([
      {
        user: testUser("bob"),
        period: "yearly",
        customerId: null,
        metadata: {
          userId: "bob",
          period: "yearly",
          pendingSongId: song,
          pendingStems: "vocals,drums",
        },
      },
    ]);
    expect(businessEvents).toEqual([
      [
        "checkout",
        {
          userId: "bob",
          email: testUser("bob").email,
          period: "yearly",
          pendingSong: true,
          returning: false,
        },
      ],
    ]);
    expect(
      (await request("/billing/checkout", "POST", { period: "monthly" }, "bob"))
        .status,
    ).toBe(200);
    expect(checkouts[1]!.metadata).toEqual({
      userId: "bob",
      period: "monthly",
    });
  });
  test("checkout validation, ownership and double-subscribe guard", async () => {
    const alices = await upload("alice");
    for (const body of [
      {},
      { period: "weekly" },
      { packId: "studio" },
      { period: "yearly", pendingStems: ["other"] },
    ])
      expect(
        (await request("/billing/checkout", "POST", body, "bob")).status,
      ).toBe(400);
    expect(
      (
        await request(
          "/billing/checkout",
          "POST",
          { period: "yearly", pendingSongId: alices },
          "bob",
        )
      ).status,
    ).toBe(404);
    const again = await request("/billing/checkout", "POST", {
      period: "yearly",
    });
    expect(again.status).toBe(409);
    expect(await again.json()).toEqual({ error: "already_subscribed" });
    // A returning subscriber reuses their Dodo customer.
    await connection.db
      .update(subscriptions)
      .set({ status: "expired" })
      .where(eq(subscriptions.userId, "alice"));
    expect(
      (await request("/billing/checkout", "POST", { period: "yearly" })).status,
    ).toBe(200);
    expect(checkouts.at(-1)!.customerId).toBe("cus_alice");
    expect(checkouts).toHaveLength(1);
  });
  test("portal opens the Dodo customer portal; 404 without a subscription", async () => {
    expect(await (await request("/billing/portal", "POST")).json()).toEqual({
      url: "https://portal.test/cus_alice",
    });
    const none = await request("/billing/portal", "POST", undefined, "bob");
    expect(none.status).toBe(404);
    expect(await none.json()).toEqual({ error: "no_subscription" });
    expect((await request("/credits")).status).toBe(404);
    expect(
      (await request("/credits/checkout", "POST", { packId: "studio" })).status,
    ).toBe(404);
  });
});
describe("free song", () => {
  test("new accounts get one song; the second split needs a plan", async () => {
    expect(await plan("bob")).toEqual({
      tier: "free",
      period: null,
      status: null,
      refillsAt: null,
      periodEndsAt: null,
      usage: { fraction: 0, level: "plenty" },
      freeSongAvailable: true,
    });
    const [first, second] = [await upload("bob"), await upload("bob")];
    const started = await request(
      `/songs/${first}/separations`,
      "POST",
      { stems: ["vocals", "drums", "bass", "guitar", "piano"] },
      "bob",
    );
    expect(started.status).toBe(200);
    const body = await started.json();
    expect(body.plan).toMatchObject({
      tier: "free",
      freeSongAvailable: false,
      usage: { fraction: 1, level: "out" },
    });
    const [row] = await connection.db.select().from(separations);
    expect(row!.plan).toBe("free");
    const refused = await request(
      `/songs/${second}/separations`,
      "POST",
      { stems: ["vocals"] },
      "bob",
    );
    expect(refused.status).toBe(402);
    expect(await refused.json()).toEqual({ error: "plan_required" });
  });
  test("a failed free split gives the free song back", async () => {
    const song = await upload("bob");
    const response = await request(
      `/songs/${song}/separations`,
      "POST",
      { stems: ["vocals"] },
      "bob",
    );
    const sep = (await response.json()).separation.id;
    expect((await plan("bob")).freeSongAvailable).toBe(false);
    await signedCallback(sep, { type: "error", message: "GPU failed" });
    expect((await plan("bob")).freeSongAvailable).toBe(true);
  });
  test("the free song covers 1–6 stems; 7–12 (two songs) needs a plan", async () => {
    const song = await upload("bob");
    const drummer = STEM_PRESETS.find((preset) => preset.id === "drummer")!;
    const refused = await request(
      `/songs/${song}/separations`,
      "POST",
      { stems: drummer.stems },
      "bob",
    );
    expect(refused.status).toBe(402);
    expect(await refused.json()).toEqual({ error: "plan_required" });
    expect((await plan("bob")).freeSongAvailable).toBe(true);
  });
  test("two concurrent free splits: exactly one is free", async () => {
    const ids = [await upload("bob"), await upload("bob")];
    const responses = await Promise.all(
      ids.map((id) =>
        request(
          `/songs/${id}/separations`,
          "POST",
          { stems: ["vocals"] },
          "bob",
        ),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([200, 402]);
  });
});
describe("monthly allowance", () => {
  test("months are anchored to the start and clamp to short months", () => {
    const anchor = new Date("2026-01-31T12:00:00.000Z");
    expect(addMonths(anchor, 1).toISOString()).toBe("2026-02-28T12:00:00.000Z");
    expect(addMonths(anchor, 2).toISOString()).toBe("2026-03-31T12:00:00.000Z");
    expect(addMonths(new Date("2027-12-31T00:00:00Z"), 2).toISOString()).toBe(
      "2028-02-29T00:00:00.000Z",
    );
    expect(allowanceWindow(anchor, new Date("2026-03-15T00:00:00Z"))).toEqual({
      start: new Date("2026-02-28T12:00:00.000Z"),
      end: new Date("2026-03-31T12:00:00.000Z"),
    });
    expect(
      allowanceWindow(anchor, new Date("2026-03-31T11:59:59Z")).start,
    ).toEqual(new Date("2026-02-28T12:00:00.000Z"));
    expect(
      allowanceWindow(anchor, new Date("2026-03-31T12:00:00Z")).start,
    ).toEqual(new Date("2026-03-31T12:00:00.000Z"));
    // A yearly subscriber's allowance still refills every month.
    expect(
      allowanceWindow(
        new Date("2026-01-10T00:00:00Z"),
        new Date("2026-09-20T00:00:00Z"),
      ),
    ).toEqual({
      start: new Date("2026-09-10T00:00:00Z"),
      end: new Date("2026-10-10T00:00:00Z"),
    });
  });
  test("last month's usage doesn't count: the allowance refills with no rollover", async () => {
    await connection.db
      .update(subscriptions)
      .set({ startedAt: new Date(Date.now() - 45 * DAY), period: "yearly" })
      .where(eq(subscriptions.userId, "alice"));
    const ids = [await upload(), await upload(), await upload()];
    for (const id of ids) await start(id);
    expect(await used()).toBe(3);
    expect(await plan()).toMatchObject({
      usage: { fraction: 1, level: "out" },
    });
    const extra = await upload();
    expect(
      (
        await request(`/songs/${extra}/separations`, "POST", {
          stems: ["vocals"],
        })
      ).status,
    ).toBe(402);
    // Move those jobs into the previous allowance month (started 45 days ago,
    // so the current month began ~15 days ago).
    for (const id of ids) {
      const [sep] = await connection.db
        .select()
        .from(separations)
        .where(eq(separations.songId, id));
      await signedCallback(sep!.id, done);
    }
    await connection.db
      .update(separations)
      .set({ createdAt: new Date(Date.now() - 20 * DAY) });
    expect(await used()).toBe(0);
    expect(await plan()).toMatchObject({
      usage: { fraction: 0, level: "plenty" },
    });
    expect(
      (
        await request(`/songs/${extra}/separations`, "POST", {
          stems: ["vocals"],
        })
      ).status,
    ).toBe(200);
    expect(await plan()).toMatchObject({
      usage: { fraction: 1 / 3, level: "plenty" },
    });
  });
  test("usage level turns low near the end of the allowance", async () => {
    const [a, b] = [await upload(), await upload()];
    await start(a);
    await start(b);
    expect((await plan()).usage).toEqual({ fraction: 2 / 3, level: "plenty" });
    const c = await upload();
    await start(c);
    expect((await plan()).usage).toEqual({ fraction: 1, level: "out" });
  });
});
describe("credit migration (drizzle/0002)", () => {
  test("unused credits become Pro until a date; empty balances don't", async () => {
    await connection.db
      .insert(user)
      .values([testUser("carol"), testUser("dave"), testUser("erin")]);
    await connection.db.insert(creditBalances).values([
      { userId: "bob", balance: 30 },
      { userId: "carol", balance: 1 },
      { userId: "dave", balance: 500 },
      { userId: "erin", balance: 0 },
    ]);
    const migration = readFileSync(
      new URL("../drizzle/0002_subscriptions.sql", import.meta.url),
      "utf8",
    );
    const grantSql = migration
      .split("--> statement-breakpoint")
      .map((part) => part.trim())
      .find((part) => part.includes('INSERT INTO "plan_grants"'))!;
    await connection.client.unsafe(grantSql);
    const grants = await connection.db.select().from(planGrants);
    const months = Object.fromEntries(
      grants.map((g) => [
        g.userId,
        (g.endsAt.getUTCFullYear() - g.startedAt.getUTCFullYear()) * 12 +
          g.endsAt.getUTCMonth() -
          g.startedAt.getUTCMonth(),
      ]),
    );
    expect(months).toEqual({ bob: 3, carol: 1, dave: 12 });
    expect(await plan("bob")).toMatchObject({
      tier: "pro",
      period: null,
      status: "canceling",
      usage: { level: "plenty" },
    });
    const song = await upload("bob");
    const drummer = STEM_PRESETS.find((preset) => preset.id === "drummer")!;
    expect(
      (
        await request(
          `/songs/${song}/separations`,
          "POST",
          { stems: drummer.stems },
          "bob",
        )
      ).status,
    ).toBe(200);
    // Expired grants give nothing.
    await connection.db
      .update(planGrants)
      .set({ endsAt: new Date(Date.now() - 1000) })
      .where(eq(planGrants.userId, "bob"));
    expect((await plan("bob")).tier).toBe("free");
  });
});
describe("songs, authentication and sweeper", () => {
  test("other user gets 404 on every song route", async () => {
    const id = await upload();
    for (const [method, suffix, body] of [
      ["GET", "", undefined],
      ["PATCH", "", { title: "Stolen" }],
      ["DELETE", "", undefined],
      ["POST", "/uploaded", undefined],
      ["POST", "/separations", { stems: ["vocals"] }],
      ["PATCH", "/project", { beatGridOffsetSec: 1 }],
      ["GET", "/lyrics", undefined],
    ] as const)
      expect(
        (await request(`/songs/${id}${suffix}`, method, body, "bob")).status,
      ).toBe(404);
    expect(
      (await (await request("/songs", "GET", undefined, "bob")).json()).songs,
    ).toEqual([]);
    expect((await request("/me", "GET", undefined, "")).status).toBe(401);
  });
  test("upload bounds, HEAD size/mime and awaiting-upload gating", async () => {
    const input = {
      title: "Song",
      filename: "test.wav",
      size: 100,
      mime: "audio/wav",
      durationSec: 120,
    };
    for (const patch of [
      { size: 100 * 1024 * 1024 + 1 },
      { durationSec: 601 },
      { mime: "text/plain" },
    ])
      expect(
        (await request("/songs", "POST", { ...input, ...patch })).status,
      ).toBe(400);
    const created = await (await request("/songs", "POST", input)).json();
    expect(created.upload.headers).toEqual({ "Content-Type": "audio/wav" });
    expect(
      (
        await request(`/songs/${created.song.id}/separations`, "POST", {
          stems: ["vocals"],
        })
      ).status,
    ).toBe(409);
    size = 101;
    expect(
      (await request(`/songs/${created.song.id}/uploaded`, "POST")).status,
    ).toBe(400);
    size = 100;
    mime = "text/plain";
    expect(
      (await request(`/songs/${created.song.id}/uploaded`, "POST")).status,
    ).toBe(400);
    expect(await used()).toBe(0);
  });
  test("artwork: declared upload gets a URL, is verified on confirm, then signed", async () => {
    const input = {
      title: "Song",
      filename: "song.mp3",
      size: 100,
      mime: "audio/mpeg",
      durationSec: 120,
    };
    for (const artwork of [
      { contentType: "image/gif", bytes: 10 },
      { contentType: "image/jpeg", bytes: 2 * 1024 * 1024 + 1 },
      { contentType: "image/jpeg", bytes: 0 },
    ])
      expect(
        (await request("/songs", "POST", { ...input, artwork })).status,
      ).toBe(400);
    const plain = await (await request("/songs", "POST", input)).json();
    expect(plain.artworkUploadUrl).toBeUndefined();
    expect(plain.song.artworkUrl).toBeNull();

    const created = await (
      await request("/songs", "POST", {
        ...input,
        artwork: { contentType: "image/png", bytes: 2048 },
      })
    ).json();
    const key = `uploads/alice/${created.song.id}/artwork`;
    // PUT with Content-Type set to the declared contentType.
    expect(created.artworkUploadUrl).toBe(`https://r2.test/${key}?put=900`);
    expect(created.song.artworkUrl).toBeNull();
    objects.set(key, { body: "", size: 2048, type: "image/png" });
    const confirmed = await (
      await request(`/songs/${created.song.id}/uploaded`, "POST")
    ).json();
    expect(confirmed.song.artworkUrl).toBe(`https://r2.test/${key}?get=3600`);
    const [listed] = (await (await request("/songs")).json()).songs.filter(
      (song: { id: string }) => song.id === created.song.id,
    );
    expect(listed.artworkUrl).toBe(`https://r2.test/${key}?get=3600`);
  });
  test("artwork that doesn't match its declaration is removed, never served", async () => {
    const make = async (artwork: { contentType: string; bytes: number }) =>
      (
        await (
          await request("/songs", "POST", {
            title: "Song",
            filename: "song.mp3",
            size: 100,
            mime: "audio/mpeg",
            durationSec: 120,
            artwork,
          })
        ).json()
      ).song.id as string;
    const wrongSize = await make({ contentType: "image/jpeg", bytes: 1000 });
    objects.set(`uploads/alice/${wrongSize}/artwork`, {
      body: "",
      size: 999,
      type: "image/jpeg",
    });
    const wrongType = await make({ contentType: "image/jpeg", bytes: 1000 });
    objects.set(`uploads/alice/${wrongType}/artwork`, {
      body: "",
      size: 1000,
      type: "text/html",
    });
    const missing = await make({ contentType: "image/webp", bytes: 1000 });
    for (const id of [wrongSize, wrongType, missing]) {
      const response = await request(`/songs/${id}/uploaded`, "POST");
      expect(response.status).toBe(200);
      expect((await response.json()).song.artworkUrl).toBeNull();
    }
    expect(deleted).toEqual([
      `uploads/alice/${wrongSize}/artwork`,
      `uploads/alice/${wrongType}/artwork`,
    ]);
  });
  test("project patches merge mixer entries and preserve other sections", async () => {
    const id = await upload();
    expect(
      (
        await request(`/songs/${id}/project`, "PATCH", {
          mixer: {
            vocals: { gain: 0.5, muted: false, soloed: true, pan: -0.2 },
          },
          tempoKey: { tempoRatio: 1.1, semitones: 2 },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(`/songs/${id}/project`, "PATCH", {
          mixer: { bass: { gain: 1, muted: true, soloed: false, pan: 0 } },
          beatGridOffsetSec: 0.1,
        })
      ).status,
    ).toBe(200);
    const detail = await (await request(`/songs/${id}`)).json();
    expect(detail.project.mixer.vocals.gain).toBe(0.5);
    expect(detail.project.mixer.bass.muted).toBe(true);
    expect(detail.project.tempoKey.semitones).toBe(2);
    expect(
      (
        await request(`/songs/${id}/project`, "PATCH", {
          mixer: { invalid: { gain: 1, muted: false, soloed: false, pan: 0 } },
        })
      ).status,
    ).toBe(400);
    // The studio fader tops out near +5.8 dB (gain ≈ 1.95); boosts must save.
    expect(
      (
        await request(`/songs/${id}/project`, "PATCH", {
          mixer: {
            drums: { gain: 1.953125, muted: false, soloed: false, pan: 0 },
          },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(`/songs/${id}/project`, "PATCH", {
          mixer: { drums: { gain: 2.5, muted: false, soloed: false, pan: 0 } },
        })
      ).status,
    ).toBe(400);
  });
  test("lyrics use shared parser and DB cache; rename invalidates cache", async () => {
    const id = await upload();
    expect(await (await request(`/songs/${id}/lyrics`)).json()).toEqual({
      lines: [
        { timeSec: 1.2, text: "Hello" },
        { timeSec: 2, text: "World" },
      ],
      synced: true,
      source: "LRCLIB",
    });
    await request(`/songs/${id}/lyrics`);
    expect(lrclibCalls).toBe(1);
    await request(`/songs/${id}`, "PATCH", { title: "New title" });
    await request(`/songs/${id}/lyrics`);
    expect(lrclibCalls).toBe(2);
  });
  test("missing lyrics return JSON null and cache the miss", async () => {
    const id = await upload();
    deps.fetch = async (url) => {
      lrclibCalls++;
      return url.includes("/get?")
        ? new Response(null, { status: 404 })
        : Response.json([]);
    };
    const response = await request(`/songs/${id}/lyrics`);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.text()).toBe("null");
    expect(await (await request(`/songs/${id}/lyrics`)).json()).toBeNull();
    expect(lrclibCalls).toBe(2);
  });
  test("jobs still waiting for a GPU move to another workspace", async () => {
    const id = await upload(),
      sep = await start(id);
    const age = (ms: number, field: "updatedAt" | "createdAt" = "updatedAt") =>
      connection.db
        .update(separations)
        .set({ [field]: new Date(Date.now() - ms) })
        .where(eq(separations.id, sep));
    const row = async () =>
      (
        await connection.db
          .select()
          .from(separations)
          .where(eq(separations.id, sep))
      )[0]!;
    await service.requeueStalled();
    expect(requeues).toEqual([]); // not stalled yet
    await age(STALL_MS + 1000);
    await service.requeueStalled();
    expect(requeues).toEqual([`call-${sep}`]);
    expect((await row()).modalCallId).toBe(`moved-1-${sep}`);
    await service.requeueStalled(); // fresh call id, clock restarted
    expect(requeues).toHaveLength(1);

    requeueResult = "stay"; // nowhere to go: keep waiting on the old call
    await age(STALL_MS + 1000);
    await service.requeueStalled();
    expect((await row()).modalCallId).toBe(`moved-1-${sep}`);
    expect((await row()).status).toBe("queued");

    await age(REQUEUE_WINDOW_MS + 1000, "createdAt"); // window over
    requeueResult = "move";
    await service.requeueStalled();
    expect(requeues).toHaveLength(2);
  });
  test("started jobs are never moved and a failed move gives the song back", async () => {
    const id = await upload(),
      sep = await start(id);
    await signedCallback(sep, {
      type: "progress",
      stage: "downloading",
      progress: 0,
      message: "Downloading",
    });
    await connection.db
      .update(separations)
      .set({ updatedAt: new Date(Date.now() - STALL_MS - 1000) })
      .where(eq(separations.id, sep));
    await service.requeueStalled();
    expect(requeues).toEqual([]);

    await signedCallback(sep, done);
    const next = await start(id);
    expect(await used()).toBe(2);
    await connection.db
      .update(separations)
      .set({ updatedAt: new Date(Date.now() - STALL_MS - 1000) })
      .where(eq(separations.id, next));
    requeueResult = "fail";
    await service.requeueStalled();
    const [row] = await connection.db
      .select()
      .from(separations)
      .where(eq(separations.id, next));
    expect(row!.status).toBe("error");
    expect(await used()).toBe(1);
  });
  test("sweeper polls after 20 minutes and refunds error/hard timeout once", async () => {
    const id = await upload(),
      sep = await start(id);
    await connection.db
      .update(separations)
      .set({ createdAt: new Date(Date.now() - 21 * 60_000) })
      .where(eq(separations.id, sep));
    await service.sweep();
    expect(await used()).toBe(1);
    pollStatus = "error";
    await service.sweep();
    await service.sweep();
    expect(await used()).toBe(0);
    const next = await start(id);
    await connection.db
      .update(separations)
      .set({ createdAt: new Date(Date.now() - 31 * 60_000) })
      .where(eq(separations.id, next));
    pollStatus = "running";
    await service.sweep();
    expect(await used()).toBe(0);
  });
  test("delete removes exact R2 prefixes and hides song", async () => {
    const id = await upload(),
      sep = await start(id);
    expect((await request(`/songs/${id}`, "DELETE")).status).toBe(200);
    expect(deleted).toEqual([`uploads/alice/${id}/`, `separations/${id}/`]);
    expect(await used()).toBe(0);
    expect((await request(`/songs/${id}`)).status).toBe(404);
    await signedCallback(sep, done);
    expect(await used()).toBe(0);
  });
  test("Better Auth magic link uses real Drizzle schema and creates a free-tier user", async () => {
    const env = loadEnv({
      DATABASE_URL: pg.url,
      PUBLIC_URL: "http://localhost:4100",
      BETTER_AUTH_SECRET: "test-auth-secret-with-at-least-32-characters",
      CALLBACK_SECRET: callbackSecret,
    });
    const auth = createAuth(connection.db, env),
      originalLog = console.log;
    let link = "";
    console.log = (...args: unknown[]) => {
      const message = String(args[0]);
      if (message.startsWith("[Timbrel magic link]"))
        link = message.slice(message.indexOf(": http") + 2);
      else originalLog(...args);
    };
    try {
      const response = await auth.handler(
        new Request("http://localhost:4100/api/auth/sign-in/magic-link", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:4100",
          },
          body: JSON.stringify({
            email: "new@example.test",
            name: "New user",
            callbackURL: "/",
          }),
        }),
      );
      expect(response.status).toBe(200);
      expect(
        link.startsWith("http://localhost:4100/api/auth/magic-link/verify"),
      ).toBe(true);
      const verified = await auth.handler(new Request(link));
      expect(verified.status).toBe(302);
      const cookie = verified.headers
        .getSetCookie()
        .map((value) => value.split(";")[0])
        .join("; ");
      expect(cookie).toContain("better-auth.session_token=");
      const actualApp = createApp({ ...deps, auth }),
        me = await actualApp.handle(
          new Request("http://localhost:4100/api/me", {
            headers: { Cookie: cookie },
          }),
        );
      expect(me.status).toBe(200);
      const body = await me.json();
      expect(body.user.email).toBe("new@example.test");
      expect(body.credits).toBeUndefined();
      expect(body.plan).toMatchObject({
        tier: "free",
        freeSongAvailable: true,
      });
    } finally {
      console.log = originalLog;
    }
  });
});

describe("stems before analysis", () => {
  const partial = {
    ...done.analysis,
    key: null,
    chords: [],
    sections: [],
  };
  const early: ModalCallback = {
    type: "done",
    result: done.result,
    analysis: partial,
    analysisPending: true,
  };
  const full: ModalCallback = { type: "analysis", analysis: done.analysis };
  test("done with analysisPending is playable at once; analysis fills in later, idempotently", async () => {
    const id = await upload(),
      sep = await start(id);
    expect((await signedCallback(sep, early)).status).toBe(200);
    let detail = await (await request(`/songs/${id}`)).json();
    expect(detail.song.status).toBe("ready");
    expect(detail.song.job.status).toBe("done");
    expect(detail.files.stems.vocals.stream).toBe(
      `https://r2.test/separations/${id}/${sep}/stream/vocals.webm?get=3600`,
    );
    expect(detail.analysisPending).toBe(true);
    expect(detail.analysis).toEqual(partial);
    expect(detail.song.bpm).toBe(120);
    expect(detail.song.key).toBeNull();
    // Modal retries: every delivery lands the same state.
    for (let i = 0; i < 2; i++)
      expect((await signedCallback(sep, full)).status).toBe(200);
    detail = await (await request(`/songs/${id}`)).json();
    expect(detail.analysisPending).toBe(false);
    expect(detail.analysis).toEqual(done.analysis);
    expect(detail.song.key).toBe("A minor");
    expect(detail.song.bpm).toBe(120);
    expect(await used()).toBe(1);
  });
  test("done without analysis at all leaves bpm/key empty", async () => {
    const id = await upload(),
      sep = await start(id);
    expect(
      (
        await signedCallback(sep, {
          type: "done",
          result: done.result,
          analysis: null,
          analysisPending: true,
        })
      ).status,
    ).toBe(200);
    const detail = await (await request(`/songs/${id}`)).json();
    expect(detail.song.status).toBe("ready");
    expect(detail.analysis).toBeNull();
    expect(detail.analysisPending).toBe(true);
    expect(detail.song.bpm).toBeNull();
  });
  test("a plain done (no analysisPending) is never pending", async () => {
    const id = await upload(),
      sep = await start(id);
    await signedCallback(sep, done);
    expect((await (await request(`/songs/${id}`)).json()).analysisPending).toBe(
      false,
    );
  });
  test("analysis is ignored unless the split is done; validated and signed", async () => {
    const id = await upload(),
      sep = await start(id);
    expect((await signedCallback(sep, full)).status).toBe(200);
    const [row] = await connection.db
      .select()
      .from(separations)
      .where(eq(separations.id, sep));
    expect(row!.status).toBe("queued");
    expect(row!.analysis).toBeNull();
    expect((await signedCallback(crypto.randomUUID(), full)).status).toBe(404);
    expect(
      (
        await signedCallback(sep, {
          type: "analysis",
        } as unknown as ModalCallback)
      ).status,
    ).toBe(400);
    expect(
      (
        await signedCallback(sep, {
          type: "analysis",
          analysis: { ...done.analysis, version: 2 },
        } as unknown as ModalCallback)
      ).status,
    ).toBe(400);
    const raw = JSON.stringify(full),
      ts = String(Math.floor(Date.now() / 1000));
    expect(
      (
        await request(`/internal/modal/${sep}`, "POST", raw, "", {
          "X-Timbrel-Timestamp": ts,
          "X-Timbrel-Signature": `sha256=${"0".repeat(64)}`,
        })
      ).status,
    ).toBe(401);
    // A failed split takes no analysis either.
    await signedCallback(sep, { type: "error", message: "GPU failed" });
    await signedCallback(sep, full);
    const [failed] = await connection.db
      .select()
      .from(separations)
      .where(eq(separations.id, sep));
    expect(failed!.analysis).toBeNull();
  });
  test("a late analysis for an older split doesn't overwrite the song's key", async () => {
    const id = await upload(),
      first = await start(id);
    await signedCallback(first, early);
    const second = await start(id);
    await signedCallback(second, done);
    await signedCallback(first, {
      type: "analysis",
      analysis: { ...done.analysis, key: "C major", bpm: 90 },
    });
    const detail = await (await request(`/songs/${id}`)).json();
    expect(detail.song.key).toBe("A minor");
    expect(detail.song.bpm).toBe(120);
    const [old] = await connection.db
      .select()
      .from(separations)
      .where(eq(separations.id, first));
    expect(old!.analysis?.key).toBe("C major");
    expect(old!.analysisPendingSince).toBeNull();
  });
  test("the sweeper stops waiting after 10 minutes and keeps the partial analysis", async () => {
    const id = await upload(),
      sep = await start(id);
    await signedCallback(sep, early);
    await service.sweep();
    expect((await (await request(`/songs/${id}`)).json()).analysisPending).toBe(
      true,
    );
    await connection.db
      .update(separations)
      .set({
        analysisPendingSince: new Date(
          Date.now() - ANALYSIS_TIMEOUT_MS - 60_000,
        ),
      })
      .where(eq(separations.id, sep));
    const warn = console.warn;
    console.warn = () => {};
    try {
      await service.sweep();
    } finally {
      console.warn = warn;
    }
    const detail = await (await request(`/songs/${id}`)).json();
    expect(detail.analysisPending).toBe(false);
    expect(detail.analysis).toEqual(partial);
    expect(detail.song.status).toBe("ready");
    // It still lands if it shows up after all.
    await signedCallback(sep, full);
    expect(
      (await (await request(`/songs/${id}`)).json()).analysis.chords,
    ).toEqual(done.analysis.chords);
  });
});
describe("original playback", () => {
  test("a signed GET of the upload from confirm on, through processing", async () => {
    const created = await (
      await request("/songs", "POST", {
        title: "Test song",
        filename: "fixture.wav",
        size: 100,
        mime: "audio/wav",
        durationSec: 120,
      })
    ).json();
    const id = created.song.id as string;
    expect((await (await request(`/songs/${id}`)).json()).original).toBeNull();
    await request(`/songs/${id}/uploaded`, "POST");
    const original = {
      url: `https://r2.test/uploads/alice/${id}/source?get=3600`,
      mime: "audio/wav",
    };
    let detail = await (await request(`/songs/${id}`)).json();
    expect(detail.song.status).toBe("uploaded");
    expect(detail.original).toEqual(original);
    const sep = await start(id);
    detail = await (await request(`/songs/${id}`)).json();
    expect(detail.song.status).toBe("processing");
    expect(detail.files).toBeNull();
    expect(detail.analysisPending).toBe(false);
    expect(detail.original).toEqual(original);
    await signedCallback(sep, { type: "error", message: "GPU failed" });
    detail = await (await request(`/songs/${id}`)).json();
    expect(detail.song.status).toBe("failed");
    expect(detail.original).toEqual(original);
    expect((await request(`/songs/${id}`, "GET", undefined, "bob")).status).toBe(
      404,
    );
  });
});
/** Reads an SSE body until `until` matches the text so far (or times out). */
async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  until: (text: string) => boolean,
  state: { text: string },
  ms = 3000,
) {
  const decoder = new TextDecoder();
  const deadline = Date.now() + ms;
  while (!until(state.text)) {
    const left = deadline - Date.now();
    if (left <= 0) throw new Error(`SSE timed out; got: ${state.text}`);
    const chunk = await Promise.race([
      reader.read(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), left)),
    ]);
    if (!chunk) continue;
    if (chunk.done) throw new Error(`SSE ended; got: ${state.text}`);
    state.text += decoder.decode(chunk.value, { stream: true });
  }
  return state.text;
}
const sseEvents = (text: string) =>
  text
    .split("\n\n")
    .map((block) => {
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      return event && data ? { event, data: JSON.parse(data) } : null;
    })
    .filter((e): e is { event: string; data: any } => !!e);
describe("live events (SSE)", () => {
  test("requires a session", async () => {
    const response = await request("/events", "GET", undefined, "");
    expect(response.status).toBe(401);
    expect(service.live.connections).toBe(0);
  });
  test("streams the user's song changes and analysis; other users see nothing", async () => {
    const id = await upload(),
      sep = await start(id);
    const response = await request("/events");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("cache-control")).toContain("no-cache");
    expect(response.headers.get("x-accel-buffering")).toBe("no");
    const bob = await request("/events", "GET", undefined, "bob");
    const reader = response.body!.getReader(),
      bobReader = bob.body!.getReader();
    const state = { text: "" },
      bobState = { text: "" };
    await readUntil(reader, (t) => t.includes(": connected"), state);
    await readUntil(bobReader, (t) => t.includes(": connected"), bobState);
    expect(service.live.connections).toBe(2);
    await signedCallback(sep, {
      type: "progress",
      stage: "separating",
      progress: 0.4,
      message: "Separating",
    });
    await readUntil(reader, (t) => sseEvents(t).length >= 1, state);
    const [progress] = sseEvents(state.text);
    expect(progress!.event).toBe("song");
    expect(progress!.data.id).toBe(id);
    expect(progress!.data.status).toBe("processing");
    expect(progress!.data.job).toMatchObject({
      status: "running",
      stage: "separating",
      progress: 0.4,
    });
    await signedCallback(sep, {
      type: "done",
      result: done.result,
      analysis: null,
      analysisPending: true,
    });
    await signedCallback(sep, { type: "analysis", analysis: done.analysis });
    await readUntil(
      reader,
      (t) => sseEvents(t).some((e) => e.event === "analysis"),
      state,
    );
    const events = sseEvents(state.text);
    expect(events.map((e) => e.event)).toEqual([
      "song",
      "song",
      "song",
      "analysis",
    ]);
    expect(events[1]!.data.status).toBe("ready");
    expect(events[2]!.data.key).toBe("A minor");
    expect(events[3]!.data).toEqual({ songId: id });
    // Renames reach open tabs too.
    await request(`/songs/${id}`, "PATCH", { title: "Renamed" });
    await readUntil(reader, (t) => sseEvents(t).length >= 5, state);
    expect(sseEvents(state.text)[4]!.data.title).toBe("Renamed");
    expect(sseEvents(bobState.text)).toEqual([]);
    await reader.cancel();
    await bobReader.cancel();
    expect(service.live.connections).toBe(0);
  });
  test("heartbeats, and cleanup when the client disconnects (real Bun server)", async () => {
    const live = new LiveUpdates(),
      controller = new AbortController();
    const reader = live
      .stream("carol", controller.signal, 20)
      .body!.getReader();
    const state = { text: "" };
    await readUntil(reader, (t) => t.includes(": heartbeat"), state);
    expect(live.connections).toBe(1);
    controller.abort();
    expect(live.connections).toBe(0);
    // Through Bun.serve: the stream flushes per event and ends on disconnect.
    const server = createApp(deps).listen(0);
    try {
      const abort = new AbortController();
      const response = await fetch(
        `http://localhost:${server.server!.port}/api/events`,
        { headers: { "x-test-user": "alice" }, signal: abort.signal },
      );
      expect(response.status).toBe(200);
      const http = response.body!.getReader(),
        httpState = { text: "" };
      await readUntil(http, (t) => t.includes(": connected"), httpState);
      expect(service.live.connections).toBe(1);
      const id = await upload();
      await readUntil(http, (t) => sseEvents(t).length >= 2, httpState);
      expect(sseEvents(httpState.text).at(-1)!.data).toMatchObject({
        id,
        status: "uploaded",
      });
      abort.abort();
      const deadline = Date.now() + 2000;
      while (service.live.connections && Date.now() < deadline)
        await new Promise((r) => setTimeout(r, 20));
      expect(service.live.connections).toBe(0);
    } finally {
      await server.stop(true);
    }
  });
});
