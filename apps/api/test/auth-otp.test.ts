import { afterAll, beforeAll, expect, test } from "bun:test";
import { connectDatabase, migrateDatabase } from "../src/db";
import { createAuth } from "../src/auth";
import { loadEnv } from "../src/env";
import { startPostgres } from "../scripts/temp-postgres";

let pg: Awaited<ReturnType<typeof startPostgres>>,
  connection: ReturnType<typeof connectDatabase>;
beforeAll(async () => {
  pg = await startPostgres();
  await migrateDatabase(pg.url);
  connection = connectDatabase(pg.url);
}, 30_000);
afterAll(async () => {
  await connection?.client.end();
  pg?.stop();
});

const ORIGIN = "http://localhost:4100";
const post = (path: string, body: unknown) =>
  new Request(`${ORIGIN}/api/auth${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify(body),
  });

/** Captures the dev transport's console lines for one email address. */
function captureMail() {
  const original = console.log,
    mail = { link: "", code: "" };
  console.log = (...args: unknown[]) => {
    const message = String(args[0]);
    if (message.startsWith("[Timbrel magic link]"))
      mail.link = message.slice(message.indexOf(": http") + 2);
    else if (message.startsWith("[Timbrel sign-in code]"))
      mail.code = message.slice(message.lastIndexOf(": ") + 2);
    else original(...args);
  };
  return { mail, restore: () => (console.log = original) };
}

test("one sign-in email carries a link and a 6-digit code; the code signs in", async () => {
  const env = loadEnv({
    DATABASE_URL: pg.url,
    PUBLIC_URL: ORIGIN,
    BETTER_AUTH_SECRET: "test-auth-secret-with-at-least-32-characters",
    CALLBACK_SECRET: "test-callback-secret",
  });
  const signups: { email: string; method: string }[] = [];
  const auth = createAuth(connection.db, env, {
      checkoutCreated() {},
      subscriptionChanged() {},
      userSignedUp: ({ email, method }) => signups.push({ email, method }),
    }),
    { mail, restore } = captureMail();
  try {
    const sent = await auth.handler(
      post("/sign-in/magic-link", { email: "Otp@Example.test", callbackURL: "/" }),
    );
    expect(sent.status).toBe(200);
    expect(mail.link.startsWith(`${ORIGIN}/api/auth/magic-link/verify`)).toBe(true);
    expect(mail.code).toMatch(/^\d{6}$/);

    const wrong = mail.code === "000000" ? "111111" : "000000";
    const bad = await auth.handler(
      post("/sign-in/email-otp", { email: "otp@example.test", otp: wrong }),
    );
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as { code?: string }).code).toBe("INVALID_OTP");

    const ok = await auth.handler(
      post("/sign-in/email-otp", { email: "otp@example.test", otp: mail.code }),
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.getSetCookie().join(";")).toContain("better-auth.session_token=");

    // The new account fires exactly one signup alert.
    expect(signups).toEqual([{ email: "otp@example.test", method: "Email code" }]);

    // The code is single-use.
    const reuse = await auth.handler(
      post("/sign-in/email-otp", { email: "otp@example.test", otp: mail.code }),
    );
    expect(reuse.status).toBe(400);

    // The link from a fresh email still works on its own.
    mail.link = "";
    await auth.handler(post("/sign-in/magic-link", { email: "otp@example.test", callbackURL: "/" }));
    const verified = await auth.handler(new Request(mail.link));
    expect(verified.status).toBe(302);
  } finally {
    restore();
  }
});

test("a new account records the ref that brought it, by code and by link", async () => {
  const env = loadEnv({
    DATABASE_URL: pg.url,
    PUBLIC_URL: ORIGIN,
    BETTER_AUTH_SECRET: "test-auth-secret-with-at-least-32-characters",
    CALLBACK_SECRET: "test-callback-secret",
  });
  const sources: (string | null)[] = [];
  const auth = createAuth(connection.db, env, {
      checkoutCreated() {},
      subscriptionChanged() {},
      userSignedUp: ({ source }) => sources.push(source),
    }),
    { mail, restore } = captureMail();
  const send = (email: string, callbackURL: string) =>
    auth.handler(post("/sign-in/magic-link", { email, callbackURL }));
  const enterCode = (email: string, ref?: string) => {
    const request = post("/sign-in/email-otp", { email, otp: mail.code });
    if (ref) request.headers.set("x-timbrel-ref", ref);
    return auth.handler(request);
  };
  try {
    await send("code@example.test", "/?ref=producthunt");
    expect((await enterCode("code@example.test", "producthunt")).status).toBe(200);

    await send("link@example.test", "/?ref=producthunt");
    const verified = await auth.handler(new Request(mail.link));
    expect(verified.status).toBe(302);
    expect(verified.headers.get("location")).toBe(`${ORIGIN}/?ref=producthunt`);

    await send("direct@example.test", "/");
    await enterCode("direct@example.test");
    await send("odd@example.test", "/");
    await enterCode("odd@example.test", "<script>");

    expect(sources).toEqual(["producthunt", "producthunt", null, null]);
  } finally {
    restore();
  }
});

test("a Google account records the ref carried through Google's redirect", async () => {
  const env = loadEnv({
    DATABASE_URL: pg.url,
    PUBLIC_URL: ORIGIN,
    BETTER_AUTH_SECRET: "test-auth-secret-with-at-least-32-characters",
    CALLBACK_SECRET: "test-callback-secret",
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
  });
  const signups: { method: string; source: string | null }[] = [];
  const auth = createAuth(connection.db, env, {
    checkoutCreated() {},
    subscriptionChanged() {},
    userSignedUp: ({ method, source }) => signups.push({ method, source }),
  });
  const start = await auth.handler(
    post("/sign-in/social", { provider: "google", callbackURL: "/?ref=producthunt" }),
  );
  const google = new URL(((await start.json()) as { url: string }).url);
  const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const idToken = `${b64({ alg: "RS256", kid: "k" })}.${b64({
    iss: "https://accounts.google.com",
    aud: "test-client",
    sub: "google-1",
    email: "google@example.test",
    email_verified: true,
    name: "Google Fan",
    nonce: google.searchParams.get("nonce") ?? undefined,
    iat: now,
    exp: now + 600,
  })}.sig`;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    Response.json({
      access_token: "token",
      id_token: idToken,
      token_type: "Bearer",
      expires_in: 600,
    })) as unknown as typeof fetch;
  try {
    const done = await auth.handler(
      new Request(
        `${ORIGIN}/api/auth/callback/google?code=abc&state=${google.searchParams.get("state")}`,
        { headers: { Cookie: start.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") } },
      ),
    );
    expect(done.headers.get("location")).toContain("/?ref=producthunt");
    expect(signups).toEqual([{ method: "Google", source: "producthunt" }]);
  } finally {
    globalThis.fetch = realFetch;
  }
});
