import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  chmod,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildYtSearchQuery, pickBestYtCandidate } from "@timbrel/core";
import { parseSpotifyLink } from "../src/import/link";
import {
  ImportFailure,
  IMPORT_MESSAGES,
  mapYtDlpError,
  toImportFailure,
} from "../src/import/errors";
import {
  createSpotifyResolver,
  parseTrackPage,
  youtubeIdFrom,
  type Fetch,
} from "../src/import/resolve";
import { RateLimiter, WorkQueue } from "../src/import/queue";
import { createYtDlp, parseSearchOutput, redact } from "../src/import/ytdlp";

const ID = "4uLU6hMCjMI75M1A2tKUQC";
const failureOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return error as ImportFailure;
  }
  throw new Error("expected a failure");
};

describe("Spotify link parsing", () => {
  test.each([
    `https://open.spotify.com/track/${ID}`,
    `https://open.spotify.com/track/${ID}?si=abc123&utm_source=copy-link`,
    `https://open.spotify.com/intl-de/track/${ID}`,
    `https://open.spotify.com/intl-pt-br/track/${ID}?si=x`,
    `https://open.spotify.com/embed/track/${ID}`,
    `open.spotify.com/track/${ID}`,
    `spotify:track:${ID}`,
    `  Listen to this on Spotify: https://open.spotify.com/track/${ID}?si=1 \n`,
    `https://open.spotify.com/album/1ATL5GLyefJaxhQzSPVrLX?highlight=spotify:track:${ID}`,
  ])("track: %s", (input) => {
    expect(parseSpotifyLink(input)).toEqual({
      kind: "track",
      id: ID,
      url: `https://open.spotify.com/track/${ID}`,
    });
  });

  test("short links are kept for the resolver", () => {
    expect(parseSpotifyLink("https://spotify.link/AbCdEf123?x=1")).toEqual({
      kind: "short",
      url: "https://spotify.link/AbCdEf123",
    });
    expect(parseSpotifyLink("spotify.app.link/AbCdEf123").kind).toBe("short");
  });

  test.each([
    ["https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M", "a playlist"],
    ["https://open.spotify.com/album/1ATL5GLyefJaxhQzSPVrLX", "an album"],
    [
      "https://open.spotify.com/intl-fr/artist/0OdUWJ0sBjDrqHygGUXeCF",
      "an artist page",
    ],
    ["spotify:playlist:37i9dQZF1DXcBWIGoYBM5M", "a playlist"],
    [
      "https://open.spotify.com/episode/512ojhOuo1ktJprKbVcKyQ",
      "a podcast episode",
    ],
  ])("not a track: %s", (input, kind) => {
    const failure = failureOf(() => parseSpotifyLink(input));
    expect(failure.code).toBe("not_a_track");
    expect(failure.userMessage).toContain(kind);
    expect(failure.userMessage).toContain("Paste a link to a single song");
  });

  test.each([
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://music.apple.com/us/album/x/1440857781?i=1440857782",
    "https://music.amazon.com/tracks/B07XYZ",
    "https://www.deezer.com/track/3135556",
    "https://tidal.com/browse/track/77646169",
    "https://soundcloud.com/artist/song",
    "https://evil.example/open.spotify.com/track/" + ID,
    `https://open.spotify.com.evil.example/track/${ID}`,
    `https://open.spotify.com:8443/track/${ID}`,
    `https://user:pw@open.spotify.com/track/${ID}`,
    "javascript:alert(1)",
    "https://open.spotify.com/track/short",
    "just some words",
    "",
  ])("unsupported: %s", (input) => {
    const failure = failureOf(() => parseSpotifyLink(input));
    expect(failure.code).toBe("unsupported_link");
    expect(failure.userMessage).toBe("Paste a Spotify song link.");
  });
});

const PAGE = `<!doctype html><html><head>
<title>Blinding Lights - song and lyrics by The Weeknd | Spotify</title>
<meta property="og:title" content="Blinding Lights"/>
<meta content="The Weeknd &#183; After Hours &#183; Song &#183; 2020" property="og:description">
<meta property="og:image" content="https://i.scdn.co/image/cover"/>
<meta name="music:duration" content="200"/>
<meta name='music:musician_description' content='The Weeknd'/>
</head><body></body></html>`;

function router(routes: Record<string, () => Response | Promise<Response>>) {
  const calls: string[] = [];
  const fetch: Fetch = async (input) => {
    calls.push(input);
    for (const [prefix, respond] of Object.entries(routes))
      if (input.startsWith(prefix)) return respond();
    return new Response("not found", { status: 404 });
  };
  return { fetch, calls };
}
const ODESLI = "https://api.song.link/v1-alpha.1/links";
const PAGE_URL = `https://open.spotify.com/track/${ID}`;
const OEMBED = "https://open.spotify.com/oembed";
const odesliBody = {
  entityUniqueId: `SPOTIFY_SONG::${ID}`,
  entitiesByUniqueId: {
    [`SPOTIFY_SONG::${ID}`]: {
      id: ID,
      type: "song",
      title: "Blinding Lights",
      artistName: "The Weeknd",
      thumbnailUrl: "https://i.scdn.co/image/odesli",
      apiProvider: "spotify",
    },
    "YOUTUBE_VIDEO::4NRXx6U8ABQ": {
      id: "4NRXx6U8ABQ",
      type: "song",
      apiProvider: "youtube",
    },
  },
  linksByPlatform: {
    youtube: {
      url: "https://www.youtube.com/watch?v=4NRXx6U8ABQ",
      entityUniqueId: "YOUTUBE_VIDEO::4NRXx6U8ABQ",
    },
    youtubeMusic: {
      url: "https://music.youtube.com/watch?v=fHI8X4OXluQ",
      entityUniqueId: "YOUTUBE_VIDEO::fHI8X4OXluQ",
    },
  },
};
const quiet = { log: () => {} };

describe("Spotify resolver (mocked network)", () => {
  test("song.link gives metadata and the YouTube Music id; page adds duration", async () => {
    const { fetch, calls } = router({
      [ODESLI]: () => Response.json(odesliBody),
      [PAGE_URL]: () => new Response(PAGE),
    });
    const resolve = createSpotifyResolver({ fetch, ...quiet });
    expect(await resolve({ kind: "track", id: ID, url: PAGE_URL })).toEqual({
      spotifyId: ID,
      url: PAGE_URL,
      title: "Blinding Lights",
      artists: ["The Weeknd"],
      album: "After Hours",
      durationSec: 200,
      coverUrl: "https://i.scdn.co/image/odesli",
      youtubeId: "fHI8X4OXluQ",
    });
    expect(calls.some((c) => c.includes(encodeURIComponent(PAGE_URL)))).toBe(
      true,
    );
    expect(calls.some((c) => c.startsWith(OEMBED))).toBe(false);
  });

  test("song.link down: the page's og:/music: tags are enough, no YouTube id", async () => {
    const { fetch } = router({
      [ODESLI]: () => new Response("rate limited", { status: 429 }),
      [PAGE_URL]: () => new Response(PAGE),
    });
    const track = await createSpotifyResolver({ fetch, ...quiet })({
      kind: "track",
      id: ID,
      url: PAGE_URL,
    });
    expect(track).toMatchObject({
      title: "Blinding Lights",
      artists: ["The Weeknd"],
      durationSec: 200,
      coverUrl: "https://i.scdn.co/image/cover",
      youtubeId: null,
    });
  });

  test("oEmbed is the last resort for the title", async () => {
    const { fetch } = router({
      [ODESLI]: () => {
        throw new Error("network down");
      },
      [OEMBED]: () =>
        Response.json({
          title: "Blinding Lights",
          thumbnail_url: "https://t/x",
        }),
      [PAGE_URL]: () => new Response("busy", { status: 503 }),
    });
    const track = await createSpotifyResolver({ fetch, ...quiet })({
      kind: "track",
      id: ID,
      url: PAGE_URL,
    });
    expect(track).toMatchObject({
      title: "Blinding Lights",
      artists: [],
      coverUrl: "https://t/x",
    });
  });

  test("nothing found → not_found", async () => {
    const { fetch } = router({});
    const resolve = createSpotifyResolver({ fetch, ...quiet });
    const error = await resolve({ kind: "track", id: ID, url: PAGE_URL }).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(ImportFailure);
    expect(error.code).toBe("not_found");
  });

  test("short link: redirects are followed to the track", async () => {
    const { fetch, calls } = router({
      "https://spotify.link/abc": () =>
        new Response(null, {
          status: 307,
          headers: { location: `https://open.spotify.com/track/${ID}?si=zz` },
        }),
      [ODESLI]: () => Response.json(odesliBody),
      [PAGE_URL]: () => new Response(PAGE),
    });
    const track = await createSpotifyResolver({ fetch, ...quiet })({
      kind: "short",
      url: "https://spotify.link/abc",
    });
    expect(track.spotifyId).toBe(ID);
    expect(calls[0]).toBe("https://spotify.link/abc");
  });

  test("short link: Branch fallback page markup, and non-track targets", async () => {
    const html = (path: string) => () =>
      new Response(`<a href="https:\\/\\/open.spotify.com\\/${path}">open</a>`);
    const track = await createSpotifyResolver({
      fetch: router({
        "https://spotify.link/page": html(`track\\/${ID}`),
        [ODESLI]: () => Response.json(odesliBody),
      }).fetch,
      ...quiet,
    })({ kind: "short", url: "https://spotify.link/page" });
    expect(track.spotifyId).toBe(ID);
    const album = await createSpotifyResolver({
      fetch: router({
        "https://spotify.link/al": html("album\\/1ATL5GLyefJaxhQzSPVrLX"),
      }).fetch,
      ...quiet,
    })({ kind: "short", url: "https://spotify.link/al" }).catch((e) => e);
    expect(album.code).toBe("not_a_track");
    // Redirects off Spotify's hosts are not followed.
    const offsite = await createSpotifyResolver({
      fetch: router({
        "https://spotify.link/x": () =>
          new Response(null, {
            status: 302,
            headers: { location: "http://169.254.169.254/" },
          }),
      }).fetch,
      ...quiet,
    })({ kind: "short", url: "https://spotify.link/x" }).catch((e) => e);
    expect(offsite.code).toBe("unsupported_link");
  });

  test("page parsing and YouTube ids", () => {
    expect(
      parseTrackPage("<title>Song - song and lyrics by A, B | Spotify</title>"),
    ).toMatchObject({
      artists: ["A", "B"],
      title: null,
    });
    expect(youtubeIdFrom("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(
      youtubeIdFrom("https://music.youtube.com/watch?v=dQw4w9WgXcQ&feature=x"),
    ).toBe("dQw4w9WgXcQ");
    expect(youtubeIdFrom("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(youtubeIdFrom("nonsense")).toBeNull();
  });
});

describe("YouTube candidate scoring", () => {
  const wanted = {
    id: ID,
    name: "Blinding Lights",
    artists: ["The Weeknd"],
    album: null,
    durationSec: 200,
    isrc: null,
    imageUrl: null,
  };
  test("query is artist + title; the official Topic upload wins over live/remix", () => {
    expect(buildYtSearchQuery(wanted)).toBe("The Weeknd Blinding Lights");
    const best = pickBestYtCandidate(
      [
        {
          id: "live0000001",
          title: "The Weeknd - Blinding Lights (Live)",
          durationSec: 260,
          channel: "Fan",
        },
        {
          id: "remix000001",
          title: "Blinding Lights (Remix)",
          durationSec: 199,
          channel: "DJ",
        },
        {
          id: "topic000001",
          title: "Blinding Lights",
          durationSec: 201,
          channel: "The Weeknd - Topic",
        },
        {
          id: "video000001",
          title: "The Weeknd - Blinding Lights (Official Video)",
          durationSec: 263,
          channel: "TheWeekndVEVO",
        },
      ],
      wanted,
    );
    expect(best?.id).toBe("topic000001");
  });
  test("all wrong-length/bad candidates → no match", () => {
    expect(
      pickBestYtCandidate(
        [
          {
            id: "live0000001",
            title: "Blinding Lights live reaction",
            durationSec: 900,
            channel: "x",
          },
        ],
        wanted,
      ),
    ).toBeNull();
  });
  test("search output parsing drops malformed rows", () => {
    expect(
      parseSearchOutput(
        "abcdefghijk\tTitle\t201\tChan - Topic\nbad\tx\tNA\tNA\nzyxwvutsrqp\tT2\tNA\tNA\n",
      ),
    ).toEqual([
      {
        id: "abcdefghijk",
        title: "Title",
        durationSec: 201,
        channel: "Chan - Topic",
      },
      { id: "zyxwvutsrqp", title: "T2", durationSec: null, channel: null },
    ]);
  });
});

describe("yt-dlp error mapping", () => {
  test.each([
    [
      "ERROR: [youtube] x: Sign in to confirm you’re not a bot. Use --cookies",
      "temporarily_unavailable",
    ],
    [
      "WARNING: The provided YouTube account cookies are no longer valid.",
      "temporarily_unavailable",
    ],
    [
      "ERROR: unable to download video data: HTTP Error 429: Too Many Requests",
      "temporarily_unavailable",
    ],
    [
      "ERROR: [youtube] x: Requested format is not available.",
      "temporarily_unavailable",
    ],
    [
      "ERROR: [youtube] x: Sign in to confirm your age. This video may be inappropriate",
      "age_restricted",
    ],
    [
      "ERROR: [youtube] x: Video unavailable. The uploader has not made this video available in your country",
      "region_blocked",
    ],
    [
      "ERROR: [youtube] x: Video unavailable. This video has been removed by the uploader",
      "video_unavailable",
    ],
    [
      "ERROR: [youtube] x: Private video. Sign in if you've been granted access",
      "video_unavailable",
    ],
    [
      "[download] File is larger than max-filesize (1 bytes > 0 bytes). Aborting.",
      "too_large",
    ],
    [
      "[download] x does not pass filter (duration <= 600), skipping ..",
      "too_long",
    ],
    ["Traceback: something odd", "failed"],
  ])("%s → %s", (output, code) => {
    const failure = mapYtDlpError(output);
    expect(failure.code).toBe(code as ImportFailure["code"]);
    expect(failure.userMessage).toBe(IMPORT_MESSAGES[failure.code]);
    expect(failure.userMessage).not.toContain("yt-dlp");
    expect(failure.userMessage).not.toContain("cookies");
  });
  test("unknown errors and timeouts become friendly failures", () => {
    expect(toImportFailure(new Error("/secret/path boom")).userMessage).toBe(
      IMPORT_MESSAGES.failed,
    );
    expect(toImportFailure(new DOMException("t", "TimeoutError")).code).toBe(
      "timeout",
    );
  });
  test("redaction hides proxy credentials and cookie paths", () => {
    const config = {
      proxy: "http://user:pw@proxy.test:8080",
      cookiesFile: "/run/secrets/ytdlp-cookies.txt",
      maxSeconds: 600,
      maxBytes: 1,
    };
    const out = redact(
      "via http://user:pw@proxy.test:8080 using /run/secrets/ytdlp-cookies.txt and /tmp/x/cookies-1.txt",
      config,
    );
    expect(out).not.toContain("pw@");
    expect(out).not.toContain("/run/secrets");
    expect(out).not.toContain("/tmp/x/cookies");
  });
});

describe("work queue and rate limiter", () => {
  test("never runs more than the concurrency at once, in FIFO order", async () => {
    const queue = new WorkQueue(2);
    let running = 0,
      peak = 0;
    const order: number[] = [];
    await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        queue.run(async () => {
          running++;
          peak = Math.max(peak, running);
          order.push(i);
          await new Promise((r) => setTimeout(r, 10));
          running--;
        }),
      ),
    );
    expect(peak).toBe(2);
    expect(order).toEqual([0, 1, 2, 3, 4, 5]);
    // A failing task frees its slot.
    await expect(
      queue.run(async () => Promise.reject(new Error("x"))),
    ).rejects.toThrow("x");
    expect(queue.running).toBe(0);
  });
  test("sliding window per key, with refunds", () => {
    let now = 0;
    const limiter = new RateLimiter(2, 1000, () => now);
    expect(limiter.take("a")).toBe(true);
    expect(limiter.take("a")).toBe(true);
    expect(limiter.take("a")).toBe(false);
    expect(limiter.take("b")).toBe(true);
    limiter.refund("a");
    expect(limiter.take("a")).toBe(true);
    now = 1001;
    expect(limiter.take("a")).toBe(true);
  });
});

describe("yt-dlp runner (fake binary, no network)", () => {
  let dir: string, bin: string, cookies: string;
  const FAKE = `#!/bin/sh
printf '%s\\n' "$@" > "$FAKE_YTDLP_LOG"
prev=""; prevprev=""; out=""; tsv=""; cookies=""
for a in "$@"; do
  [ "$prev" = "-o" ] && out="$a"
  [ "$prev" = "--cookies" ] && cookies="$a"
  [ "$prevprev" = "--print-to-file" ] && tsv="$a"
  prevprev="$prev"; prev="$a"
done
if [ -n "$cookies" ] && [ -f "$cookies" ]; then cat "$cookies" > "$FAKE_YTDLP_LOG.cookies"; echo "# rewritten" >> "$cookies"; fi
case "$FAKE_YTDLP_MODE" in
  ok) d=$(dirname "$out"); printf 'OggSfakeaudio' > "$d/audio.webm"; printf '%s\\t212.5\\tA title\\n' "$d/audio.webm" >> "$tsv"; exit 0;;
  bot) echo "ERROR: [youtube] abc: Sign in to confirm you’re not a bot. Use --cookies $cookies" >&2; exit 1;;
  filter) echo "[download] Long one does not pass filter (!is_live & duration <= 600), skipping .."; exit 0;;
  search) printf 'abcdefghijk\\tBlinding Lights\\t201\\tThe Weeknd - Topic\\n'; exit 0;;
  slow) sleep 5; exit 0;;
esac
exit 3
`;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "timbrel-fake-ytdlp-"));
    bin = join(dir, "yt-dlp");
    cookies = join(dir, "ytdlp-cookies.txt");
    await writeFile(bin, FAKE);
    await chmod(bin, 0o755);
    await writeFile(
      cookies,
      "# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tSID\tsecret\n",
    );
    await chmod(cookies, 0o400);
    process.env.FAKE_YTDLP_LOG = join(dir, "args.log");
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });
  const ytdlp = (extra: Partial<Parameters<typeof createYtDlp>[0]> = {}) =>
    createYtDlp({
      binary: bin,
      cookiesFile: cookies,
      proxy: "http://user:pw@proxy.test:8080",
      potUrl: "http://bgutil:4416",
      maxSeconds: 600,
      maxBytes: 100 * 1024 * 1024,
      ...extra,
    });
  const args = async () =>
    (await readFile(process.env.FAKE_YTDLP_LOG!, "utf8")).split("\n");

  test("download: flags, private cookie copy, result file", async () => {
    process.env.FAKE_YTDLP_MODE = "ok";
    const dest = await mkdtemp(join(dir, "dl-"));
    const audio = await ytdlp().download("abcdefghijk", dest);
    expect(audio).toMatchObject({
      path: join(dest, "audio.webm"),
      mime: "audio/webm",
      durationSec: 212.5,
      title: "A title",
      size: 13,
    });
    const used = await args();
    for (const flag of [
      "--js-runtimes",
      "deno",
      "--proxy",
      "http://user:pw@proxy.test:8080",
      "--max-filesize",
      "100M",
      "bestaudio/best",
      "--match-filter",
      "!is_live & duration <= 600",
    ])
      expect(used).toContain(flag);
    expect(used).toContain("youtubepot-bgutilhttp:base_url=http://bgutil:4416");
    expect(used.at(-2)).toBe("https://www.youtube.com/watch?v=abcdefghijk");
    // yt-dlp got a copy, never the mounted (read-only) original…
    const cookieArg = used[used.indexOf("--cookies") + 1]!;
    expect(cookieArg).not.toBe(cookies);
    expect(
      await readFile(`${process.env.FAKE_YTDLP_LOG}.cookies`, "utf8"),
    ).toContain("SID\tsecret");
    expect(await readFile(cookies, "utf8")).not.toContain("rewritten");
    // …and the copy is gone afterwards.
    expect((await readdir(dest)).some((f) => f.startsWith("cookies-"))).toBe(
      false,
    );
  });

  test("bot check → temporarily unavailable, detail redacted", async () => {
    process.env.FAKE_YTDLP_MODE = "bot";
    const dest = await mkdtemp(join(dir, "dl-"));
    const error = (await ytdlp()
      .download("abcdefghijk", dest)
      .catch((e) => e)) as ImportFailure;
    expect(error.code).toBe("temporarily_unavailable");
    expect(error.userMessage).toBe(IMPORT_MESSAGES.temporarily_unavailable);
    expect(error.detail).toContain("not a bot");
    expect(error.detail).not.toContain(dir);
  });

  test("match filter skip → too long", async () => {
    process.env.FAKE_YTDLP_MODE = "filter";
    const dest = await mkdtemp(join(dir, "dl-"));
    const error = (await ytdlp()
      .download("abcdefghijk", dest)
      .catch((e) => e)) as ImportFailure;
    expect(error.code).toBe("too_long");
  });

  test("search parses candidates; unreadable cookies fail closed", async () => {
    process.env.FAKE_YTDLP_MODE = "search";
    expect(await ytdlp().search("The Weeknd Blinding Lights", 5)).toEqual([
      {
        id: "abcdefghijk",
        title: "Blinding Lights",
        durationSec: 201,
        channel: "The Weeknd - Topic",
      },
    ]);
    expect((await args()).at(-2)).toBe("ytsearch5:The Weeknd Blinding Lights");
    const missing = await ytdlp({ cookiesFile: join(dir, "missing.txt") })
      .search("x", 5)
      .catch((e) => e);
    expect(missing.code).toBe("temporarily_unavailable");
  });

  test("a hung process is killed at the timeout; missing binary is unavailable", async () => {
    process.env.FAKE_YTDLP_MODE = "slow";
    const dest = await mkdtemp(join(dir, "dl-"));
    const error = await ytdlp({ timeoutMs: 200 })
      .download("abcdefghijk", dest)
      .catch((e) => e);
    expect(error.code).toBe("timeout");
    const absent = await ytdlp({
      binary: join(dir, "nope"),
      cookiesFile: undefined,
    })
      .search("x", 5)
      .catch((e) => e);
    expect(absent.code).toBe("temporarily_unavailable");
  });
});

import { durationMatches } from "../src/import/service";
test("durationMatches allows 8 s or 5 %, whichever is larger", () => {
  expect(durationMatches(210, 200)).toBe(true); // 5 % of 200 = 10 s
  expect(durationMatches(211, 200)).toBe(false);
  expect(durationMatches(128, 120)).toBe(true); // 8 s floor beats 6 s
  expect(durationMatches(129, 120)).toBe(false);
  expect(durationMatches(612, 600)).toBe(true);
  expect(durationMatches(631, 600)).toBe(false);
  expect(durationMatches(null, 200)).toBe(true);
  expect(durationMatches(200, null)).toBe(true);
});
