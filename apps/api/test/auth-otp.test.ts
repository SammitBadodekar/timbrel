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
