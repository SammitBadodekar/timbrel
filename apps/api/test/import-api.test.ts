import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "bun:test";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { createApp, type Dependencies } from "../src/app-factory";
import { connectDatabase, migrateDatabase } from "../src/db";
import { creditBalances, songs, user } from "../src/db/schema";
import { StudioService } from "../src/service";
import { LinkImporter, type LinkImportDeps } from "../src/import/service";
import { ImportFailure } from "../src/import/errors";
import type { ResolvedTrack } from "../src/import/resolve";
import type { YtCandidate } from "@timbrel/core";
import { startPostgres } from "../scripts/temp-postgres";

const ID = "4uLU6hMCjMI75M1A2tKUQC";
const LINK = `https://open.spotify.com/intl-de/track/${ID}?si=abc`;
let pg: Awaited<ReturnType<typeof startPostgres>>,
  connection: ReturnType<typeof connectDatabase>;
let deps: Dependencies;
const puts: { key: string; size: number; mime: string }[] = [],
  deleted: string[] = [],
  searches: string[] = [],
  downloads: string[] = [];
// Fakes: no network, no yt-dlp, no copyrighted audio.
let track: ResolvedTrack;
let candidates: YtCandidate[] = [];
let downloadError: Error | null = null;
let downloadGate: Promise<void> | null = null;
let downloadSeconds = 201;
const artworkFetches: string[] = [];
let artworkResponse = () =>
  new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
    headers: { "content-type": "image/jpeg" },
  });
const testUser = (id: string) => ({
  id,
  email: `${id}@example.test`,
  name: id,
  image: null,
});

function linkImport(overrides: Partial<LinkImportDeps> = {}): LinkImportDeps {
  return {
    enabled: true,
    resolve: async (link) => {
      if (link.kind !== "track") throw new Error("unexpected short link");
      return track;
    },
    downloader: {
      search: async (query) => {
        searches.push(query);
        return candidates;
      },
      download: async (videoId, dir) => {
        downloads.push(videoId);
        if (downloadGate) await downloadGate;
        if (downloadError) throw downloadError;
        const path = join(dir, "audio.webm");
        await writeFile(path, "OggS-fake-bytes");
        return {
          path,
          size: 15,
          mime: "audio/webm",
          durationSec: downloadSeconds,
          title: "x",
        };
      },
    },
    log: () => {},
    fetch: async (url) => {
      artworkFetches.push(url);
      return artworkResponse();
    },
    ...overrides,
  };
}

function build(overrides: Partial<LinkImportDeps> = {}) {
  const full = { ...deps, linkImport: linkImport(overrides) };
  const importer = new LinkImporter(new StudioService(full), full.linkImport);
  return { app: createApp(full, importer), importer };
}

async function call(
  app: ReturnType<typeof createApp>,
  path: string,
  method = "GET",
  body?: unknown,
  userId = "alice",
) {
  const response = await app.handle(
    new Request(`http://localhost${path}`, {
      method,
      headers: {
        "x-test-user": userId,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
  return { status: response.status, body: (await response.json()) as any };
}

beforeAll(async () => {
  pg = await startPostgres();
  await migrateDatabase(pg.url);
  connection = connectDatabase(pg.url);
  deps = {
    db: connection.db,
    publicUrl: "http://localhost:4100",
    callbackSecret: "secret",
    dodoWebhookSecret: "whsec_dGVzdA==",
    proProductIds: ["prod_yearly"],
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
      presignPut: (key) => ({ url: `https://r2.test/${key}`, headers: {} }),
      presignGet: (key) => `https://r2.test/${key}`,
      stat: async () => ({ size: 15, type: "audio/webm" }),
      read: async () => "{}",
      put: async (key, body, mime) => {
        puts.push({ key, size: body.size, mime });
      },
      deletePrefix: async (prefix) => {
        deleted.push(prefix);
      },
    },
    modal: {
      start: async (input) => ({ callId: `call-${input.separationId}` }),
      poll: async () => ({ status: "running" }),
    },
    payments: {
      checkout: async () => "https://checkout.test",
      portal: async () => "https://portal.test",
    },
  };
}, 30_000);
afterAll(async () => {
  await connection?.client.end();
  pg?.stop();
});
beforeEach(async () => {
  await connection.db.execute(
    sql`TRUNCATE projects, separations, songs, purchases, credit_ledger, credit_balances, session, account, verification, "user" CASCADE`,
  );
  await connection.db.insert(user).values([testUser("alice"), testUser("bob")]);
  await connection.db
    .insert(creditBalances)
    .values([{ userId: "alice", balance: 3 }]);
  track = {
    spotifyId: ID,
    url: `https://open.spotify.com/track/${ID}`,
    title: "Blinding Lights",
    artists: ["The Weeknd"],
    album: "After Hours",
    durationSec: 200,
    coverUrl: "https://i.scdn.co/image/cover",
    youtubeId: null,
  };
  candidates = [
    {
      id: "live0000001",
      title: "Blinding Lights (Live)",
      durationSec: 260,
      channel: "Fan",
    },
    {
      id: "topic000001",
      title: "Blinding Lights",
      durationSec: 201,
      channel: "The Weeknd - Topic",
    },
  ];
  downloadError = null;
  downloadGate = null;
  downloadSeconds = 201;
  artworkResponse = () =>
    new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
      headers: { "content-type": "image/jpeg" },
    });
  for (const list of [puts, deleted, searches, downloads, artworkFetches])
    list.length = 0;
});

describe("POST /api/songs/import", () => {
  test("feature flag off: 404 and hidden from /me", async () => {
    const { app } = build({ enabled: false });
    expect((await call(app, "/api/me")).body.features).toEqual({
      linkImport: false,
    });
    const response = await call(app, "/api/songs/import", "POST", {
      url: LINK,
    });
    expect(response.status).toBe(404);
    expect(response.body.error).toBe("link_import_disabled");
    const noConfig = createApp(deps);
    expect(
      (await call(noConfig, "/api/songs/import", "POST", { url: LINK })).status,
    ).toBe(404);
  });

  test("requires a session", async () => {
    const { app } = build();
    expect(
      (await call(app, "/api/songs/import", "POST", { url: LINK }, "nobody"))
        .status,
    ).toBe(401);
  });

  test("non-Spotify links and playlists are rejected with UI copy", async () => {
    const { app } = build();
    const youtube = await call(app, "/api/songs/import", "POST", {
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    });
    expect(youtube).toEqual({
      status: 400,
      body: {
        error: "unsupported_link",
        message: "Paste a Spotify song link.",
      },
    });
    const playlist = await call(app, "/api/songs/import", "POST", {
      url: "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
    });
    expect(playlist.status).toBe(400);
    expect(playlist.body.error).toBe("not_a_track");
    expect(playlist.body.message).toContain("playlist");
    expect((await call(app, "/api/songs/import", "POST", {})).status).toBe(400);
    expect(await connection.db.select().from(songs)).toEqual([]);
  });

  test("imports: importing → uploaded with metadata, then separates normally", async () => {
    const { app, importer } = build();
    const me = await call(app, "/api/me");
    expect(me.body.features).toEqual({ linkImport: true });
    const started = await call(app, "/api/songs/import", "POST", { url: LINK });
    expect(started.status).toBe(202);
    expect(started.body.song).toMatchObject({
      status: "importing",
      title: "Spotify song",
      source: {
        provider: "spotify",
        url: `https://open.spotify.com/track/${ID}`,
      },
      importError: null,
    });
    const id = started.body.song.id;
    await importer.idle();
    const listed = (await call(app, "/api/songs")).body.songs[0];
    expect(listed).toMatchObject({
      id,
      status: "uploaded",
      title: "Blinding Lights",
      artist: "The Weeknd",
      durationSec: 201,
      coverUrl: "https://i.scdn.co/image/cover",
      source: {
        provider: "spotify",
        url: `https://open.spotify.com/track/${ID}`,
      },
      importError: null,
    });
    expect(searches).toEqual(["The Weeknd Blinding Lights"]);
    expect(downloads).toEqual(["topic000001"]);
    // The Spotify cover is copied into R2 instead of hot-linked.
    expect(artworkFetches).toEqual(["https://i.scdn.co/image/cover"]);
    expect(puts).toEqual([
      { key: `uploads/alice/${id}/artwork`, size: 4, mime: "image/jpeg" },
      { key: `uploads/alice/${id}/source`, size: 15, mime: "audio/webm" },
    ]);
    expect(listed.artworkUrl).toBe(
      `https://r2.test/uploads/alice/${id}/artwork`,
    );
    const [row] = await connection.db
      .select()
      .from(songs)
      .where(eq(songs.id, id));
    expect(row).toMatchObject({
      size: 15,
      mime: "audio/webm",
      inputKey: `uploads/alice/${id}/source`,
    });
    // The existing separation flow works unchanged (here: the free song).
    const separation = await call(app, `/api/songs/${id}/separations`, "POST", {
      stems: ["vocals", "drums"],
    });
    expect(separation.status).toBe(200);
    expect((await call(app, `/api/songs/${id}`)).body.song.status).toBe(
      "processing",
    );
  });

  test("song.link's YouTube id skips the search; other users can't see the song", async () => {
    const { app, importer } = build();
    track.youtubeId = "fHI8X4OXluQ";
    const { body } = await call(app, "/api/songs/import", "POST", {
      url: `spotify:track:${ID}`,
    });
    await importer.idle();
    expect(searches).toEqual([]);
    expect(downloads).toEqual(["fHI8X4OXluQ"]);
    expect(
      (await call(app, `/api/songs/${body.song.id}`, "GET", undefined, "bob"))
        .status,
    ).toBe(404);
  });

  test("a song.link match with the wrong length falls back to the scored search", async () => {
    const { app, importer } = build();
    track.youtubeId = "musicvideo1";
    downloadSeconds = 260; // official video with a 60 s intro
    const { body } = await call(app, "/api/songs/import", "POST", {
      url: `spotify:track:${ID}`,
    });
    await importer.idle();
    expect(searches.length).toBe(1);
    expect(downloads).toEqual(["musicvideo1", "topic000001"]);
    expect(
      (await call(app, `/api/songs/${body.song.id}`)).body.song.status,
    ).toBe("uploaded");
  });

  test("an importing song can't be separated yet", async () => {
    let release!: () => void;
    downloadGate = new Promise((r) => (release = r));
    const { app, importer } = build();
    const { body } = await call(app, "/api/songs/import", "POST", {
      url: LINK,
    });
    const blocked = await call(
      app,
      `/api/songs/${body.song.id}/separations`,
      "POST",
      { stems: ["vocals"] },
    );
    expect(blocked.status).toBe(409);
    release();
    await importer.idle();
  });

  test("failures are friendly and retryable; raw errors stay server-side", async () => {
    const logs: unknown[][] = [];
    const { app, importer } = build({ log: (...args) => logs.push(args) });
    downloadError = new ImportFailure(
      "temporarily_unavailable",
      undefined,
      "ERROR: Sign in to confirm you’re not a bot --cookies /tmp/cookies-1.txt",
    );
    const { body } = await call(app, "/api/songs/import", "POST", {
      url: LINK,
    });
    await importer.idle();
    const failed = (await call(app, `/api/songs/${body.song.id}`)).body.song;
    expect(failed.status).toBe("import_failed");
    expect(failed.importError).toBe(
      "Import is temporarily unavailable. Try again later, or upload the file.",
    );
    expect(JSON.stringify(failed)).not.toContain("cookies");
    expect(JSON.stringify(logs)).toContain("not a bot");
    expect(puts.filter((put) => put.key.endsWith("/source"))).toEqual([]);

    downloadError = null;
    const retried = await call(
      app,
      `/api/songs/${body.song.id}/import/retry`,
      "POST",
    );
    expect(retried.status).toBe(202);
    expect(retried.body.song.status).toBe("importing");
    await importer.idle();
    expect(
      (await call(app, `/api/songs/${body.song.id}`)).body.song,
    ).toMatchObject({
      status: "uploaded",
      importError: null,
    });
    expect(
      (await call(app, `/api/songs/${body.song.id}/import/retry`, "POST"))
        .status,
    ).toBe(409);
  });

  test.each([
    [
      "no match",
      () =>
        (candidates = [
          {
            id: "x0000000001",
            title: "Other (Live cover)",
            durationSec: 900,
            channel: null,
          },
        ]),
      "We couldn’t find a recording",
    ],
    [
      "too long on Spotify",
      () => (track.durationSec = 601),
      "longer than 10 minutes",
    ],
    [
      "too long on YouTube",
      () => (downloadSeconds = 700),
      "longer than 10 minutes",
    ],
    [
      "unexpected crash",
      () => (downloadError = new Error("ENOSPC /var/lib/secret")),
      "We couldn’t import this song",
    ],
  ])("%s", async (_, arrange, message) => {
    arrange();
    const { app, importer } = build();
    const { body } = await call(app, "/api/songs/import", "POST", {
      url: LINK,
    });
    await importer.idle();
    const song = (await call(app, `/api/songs/${body.song.id}`)).body.song;
    expect(song.status).toBe("import_failed");
    expect(song.importError).toContain(message);
    expect(song.importError).not.toContain("secret");
    expect(puts.filter((put) => put.key.endsWith("/source"))).toEqual([]);
  });

  test("a hung import hits the deadline", async () => {
    downloadGate = new Promise(() => {});
    const { app, importer } = build({ timeoutMs: 50 });
    const { body } = await call(app, "/api/songs/import", "POST", {
      url: LINK,
    });
    await importer.idle();
    expect(
      (await call(app, `/api/songs/${body.song.id}`)).body.song.importError,
    ).toBe("The import took too long. Try again.");
  });

  test("at most 2 concurrent imports per user and N per hour", async () => {
    let release!: () => void;
    downloadGate = new Promise((r) => (release = r));
    const { app, importer } = build({ hourlyLimit: 3 });
    const results = await Promise.all(
      [1, 2, 3].map(() =>
        call(app, "/api/songs/import", "POST", { url: LINK }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([202, 202, 429]);
    expect(results.find((r) => r.status === 429)!.body).toEqual({
      error: "too_many_imports",
      message: "Two songs are already importing. Wait for one to finish.",
    });
    // Another user is unaffected.
    expect(
      (await call(app, "/api/songs/import", "POST", { url: LINK }, "bob"))
        .status,
    ).toBe(202);
    release();
    await importer.idle();
    expect(
      (await call(app, "/api/songs/import", "POST", { url: LINK })).status,
    ).toBe(202);
    await importer.idle();
    const limited = await call(app, "/api/songs/import", "POST", { url: LINK });
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe("import_rate_limited");
  });

  test("global queue runs two imports at a time", async () => {
    let release!: () => void;
    downloadGate = new Promise((r) => (release = r));
    const { app, importer } = build({ concurrency: 2 });
    await call(app, "/api/songs/import", "POST", { url: LINK });
    await call(app, "/api/songs/import", "POST", { url: LINK });
    await call(app, "/api/songs/import", "POST", { url: LINK }, "bob");
    await new Promise((r) => setTimeout(r, 30));
    expect(importer.queue.running).toBe(2);
    expect(importer.queue.queued).toBe(1);
    release();
    await importer.idle();
    expect(downloads.length).toBe(3);
  });

  test("deleting while importing cleans up the uploaded object", async () => {
    let release!: () => void;
    downloadGate = new Promise((r) => (release = r));
    const { app, importer } = build();
    const { body } = await call(app, "/api/songs/import", "POST", {
      url: LINK,
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(
      (await call(app, `/api/songs/${body.song.id}`, "DELETE")).status,
    ).toBe(200);
    release();
    await importer.idle();
    expect(
      deleted.filter((p) => p === `uploads/alice/${body.song.id}/`).length,
    ).toBe(2);
    expect((await call(app, "/api/songs")).body.songs).toEqual([]);
  });

  test("imports orphaned by a restart are marked failed", async () => {
    const { app } = build();
    await connection.db.insert(songs).values({
      id: "orphan",
      userId: "alice",
      title: "Spotify song",
      inputKey: "uploads/alice/orphan/source",
      size: 0,
      mime: "audio/webm",
      status: "importing",
      sourceProvider: "spotify",
      sourceUrl: `https://open.spotify.com/track/${ID}`,
    });
    const { importer } = build();
    expect(await importer.failOrphaned()).toBe(1);
    expect((await call(app, "/api/songs/orphan")).body.song).toMatchObject({
      status: "import_failed",
      importError: "The import was interrupted. Try again.",
    });
  });
});

describe("Spotify artwork", () => {
  test("a bad or off-site cover never fails the import", async () => {
    const { app, importer } = build();
    artworkResponse = () =>
      new Response("<html>", { headers: { "content-type": "text/html" } });
    const first = await call(app, "/api/songs/import", "POST", { url: LINK });
    await importer.idle();
    const song = (await call(app, `/api/songs/${first.body.song.id}`)).body
      .song;
    expect(song.status).toBe("uploaded");
    expect(song.artworkUrl).toBeNull();
    expect(song.coverUrl).toBe("https://i.scdn.co/image/cover");

    artworkFetches.length = 0;
    track.coverUrl = "http://169.254.169.254/latest/meta-data";
    const second = await call(app, "/api/songs/import", "POST", { url: LINK });
    await importer.idle();
    expect(artworkFetches).toEqual([]); // not an image CDN: never fetched
    expect(
      (await call(app, `/api/songs/${second.body.song.id}`)).body.song
        .artworkUrl,
    ).toBeNull();
  });
});
