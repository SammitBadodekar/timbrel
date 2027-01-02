import { betterAuth } from "better-auth";
import { getOAuthState } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP, magicLink } from "better-auth/plugins";
import { parseSource } from "@timbrel/core/source";
import type { Database } from "./db";
import * as schema from "./db/schema";
import type { Env } from "./env";
import { sendEmail } from "./email";
import type { Events } from "./events";

/** Codes and links share one lifetime so the email states a single expiry. */
const SIGN_IN_TTL_SECONDS = 300;

async function sendSignInEmail(
  env: Env,
  email: string,
  { url, otp }: { url?: string; otp?: string },
) {
  if (!env.ses && !env.resendKey) {
    // Dev/test transport. Keep the link on its own line: tests parse it.
    if (url) console.log(`[Timbrel magic link] ${email}: ${url}`);
    if (otp) console.log(`[Timbrel sign-in code] ${email}: ${otp}`);
    return;
  }
  const lines = ["Sign in to Timbrel Studio", ""];
  if (otp) lines.push(`Your sign-in code: ${otp}`, "");
  if (url)
    lines.push(
      otp ? "Or open this sign-in link:" : "Open this sign-in link:",
      url,
      "",
    );
  lines.push("The code and link expire in 5 minutes.");
  const subject = otp
    ? `${otp} is your Timbrel sign-in code`
    : "Sign in to Timbrel Studio";
  await sendEmail(env, email, subject, lines.join("\n"));
}

/** Which sign-in created the account, from the better-auth endpoint path. */
function signupMethod(path: string | undefined) {
  if (!path) return "Unknown";
  if (path.startsWith("/callback")) return "Google";
  if (path.includes("email-otp")) return "Email code";
  if (path.includes("magic-link")) return "Magic link";
  return path;
}

/**
 * Referral tag of a new account. The studio puts `?ref=` on the return address
 * of Google and emailed-link sign-ins, and in a header when a code signs in.
 */
async function signupSource(
  ctx: { path?: string; query?: unknown; headers?: Headers } | null | undefined,
) {
  const fromHeader = parseSource(ctx?.headers?.get("x-timbrel-ref"));
  if (fromHeader) return fromHeader;
  const returnTo = ctx?.path?.startsWith("/callback")
    ? (await getOAuthState())?.callbackURL
    : (ctx?.query as { callbackURL?: unknown } | undefined)?.callbackURL;
  if (typeof returnTo !== "string") return null;
  const url = new URL(returnTo, "http://localhost");
  return parseSource(url.searchParams.get("ref"));
}

export function createAuth(db: Database, env: Env, events?: Events) {
  /*
   * One email, two ways in: POST /sign-in/magic-link mints the link (magicLink
   * plugin) and, inside sendMagicLink, a 6-digit sign-in code through the
   * emailOTP plugin's server-only createVerificationOTP endpoint. The studio
   * verifies the code with POST /sign-in/email-otp; the link keeps working.
   * A resend calls the same endpoint again, which rotates both.
   */
  // Assigned below; sendMagicLink only runs after createAuth returns.
  let mintOtp: ((email: string) => Promise<string>) | undefined;
  const auth = betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema }),
    secret: env.betterAuthSecret,
    baseURL: env.betterAuthUrl,
    basePath: "/api/auth",
    trustedOrigins: [env.publicUrl],
    databaseHooks: {
      user: {
        create: {
          after: async (user, ctx) => {
            try {
              events?.userSignedUp({
                userId: user.id,
                email: user.email,
                method: signupMethod(ctx?.path),
                source: await signupSource(ctx).catch(() => null),
              });
            } catch {
              // An alert must never fail the sign-up.
            }
          },
        },
      },
    },
    socialProviders:
      env.googleId && env.googleSecret
        ? { google: { clientId: env.googleId, clientSecret: env.googleSecret } }
        : {},
    plugins: [
      magicLink({
        storeToken: "hashed",
        expiresIn: SIGN_IN_TTL_SECONDS,
        sendMagicLink: async ({ email, url }) => {
          const otp = await mintOtp?.(email);
          await sendSignInEmail(env, email, { url, otp });
        },
      }),
      emailOTP({
        otpLength: 6,
        expiresIn: SIGN_IN_TTL_SECONDS,
        storeOTP: "hashed",
        allowedAttempts: 5,
        // Direct /email-otp/send-verification-otp calls get a code-only email.
        sendVerificationOTP: async ({ email, otp }) => {
          await sendSignInEmail(env, email, { otp });
        },
      }),
    ],
  });
  mintOtp = (email) =>
    auth.api.createVerificationOTP({ body: { email, type: "sign-in" } });
  return auth;
}
export type Auth = ReturnType<typeof createAuth>;
