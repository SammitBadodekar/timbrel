import { createAuthClient } from "better-auth/react";
import { emailOTPClient, magicLinkClient } from "better-auth/client/plugins";
import { redirect } from "@tanstack/react-router";
import { MOCK, ApiError } from "./api";
import { mockLogin, mockLogout } from "./mock";
// Captures `?plan=yearly|monthly` from the landing page before routing.
import "./billing";
import { clearStemCache } from "./stemCache";
// Captures `?ref=producthunt` from the landing page before routing.
import { source, withSource } from "./source";
import { meQuery, queryClient } from "./queries";
import { identify, resetIdentity, track } from "./analytics";
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  basePath: "/api/auth",
  plugins: [magicLinkClient(), emailOTPClient()],
});
const signedOut = (error: unknown) =>
  (error instanceof ApiError && error.status === 401) ||
  (error as { status?: number }).status === 401;
/** Tells the next page load whether to fetch the sign-in page early. */
function remember(signedIn: boolean) {
  try {
    if (signedIn) localStorage.setItem("timbrel-signed-in", "1");
    else localStorage.removeItem("timbrel-signed-in");
  } catch {
    // Storage blocked: the next load just skips the head start.
  }
}
export async function requireAuth() {
  const known = queryClient.getQueryData(meQuery.queryKey);
  const fresh = queryClient.fetchQuery(meQuery).then((me) => {
    identify(me);
    remember(true);
    return me;
  });
  // Already signed in: change pages now and check the session behind it.
  if (known) {
    void fresh.catch((error) => {
      if (!signedOut(error)) return;
      remember(false);
      window.location.assign("/login");
    });
    return { me: known };
  }
  try {
    return { me: await fresh };
  } catch (error) {
    if (signedOut(error)) {
      remember(false);
      throw redirect({ to: "/login" });
    }
    throw error;
  }
}
export async function signInGoogle() {
  if (MOCK) {
    mockLogin();
    window.location.assign("/");
    return;
  }
  track("sign_in_started", { method: "google" });
  const { error } = await authClient.signIn.social({
    provider: "google",
    callbackURL: withSource("/"),
  });
  if (error) throw new Error(error.message || "Could not sign in.");
}
export async function sendMagicLink(email: string) {
  if (MOCK) return;
  track("sign_in_started", { method: "email" });
  const { error } = await authClient.signIn.magicLink({
    email,
    callbackURL: withSource("/"),
    errorCallbackURL: "/login",
  });
  if (error) throw new Error(error.message || "Could not send a sign-in link.");
  track("sign_in_code_sent");
}
/** Why a sign-in code was not accepted; each maps to one status line. */
export type CodeFailure = "invalid" | "expired" | "too-many" | "network";
export class SignInCodeError extends Error {
  constructor(readonly reason: CodeFailure) {
    super(reason);
  }
}

/** Local demo only: this code signs in, 000000 expires, 999999 fails to reach the server. */
export const MOCK_SIGN_IN_CODE = "481073";

/**
 * The API mails one message with a magic link and a 6-digit code (see
 * apps/api/src/auth.ts), so "send" is the magic-link request and the code is
 * checked with better-auth's emailOTP sign-in.
 */
export async function verifySignInCode(email: string, otp: string) {
  try {
    await checkSignInCode(email, otp);
    track("signed_in", { method: "email_code" });
  } catch (error) {
    if (error instanceof SignInCodeError) track("sign_in_code_failed", { reason: error.reason });
    throw error;
  }
}
async function checkSignInCode(email: string, otp: string) {
  if (MOCK) {
    await new Promise((resolve) => setTimeout(resolve, 900));
    if (otp === "000000") throw new SignInCodeError("expired");
    if (otp === "999999") throw new SignInCodeError("network");
    if (otp !== MOCK_SIGN_IN_CODE) throw new SignInCodeError("invalid");
    mockLogin();
    return;
  }
  let result: Awaited<ReturnType<typeof authClient.signIn.emailOtp>>;
  try {
    result = await authClient.signIn.emailOtp(
      { email, otp },
      source ? { headers: { "x-timbrel-ref": source } } : undefined,
    );
  } catch {
    throw new SignInCodeError("network");
  }
  const { error } = result;
  if (!error) return;
  if (error.code === "OTP_EXPIRED") throw new SignInCodeError("expired");
  if (error.code === "TOO_MANY_ATTEMPTS") throw new SignInCodeError("too-many");
  if (error.code === "INVALID_OTP") throw new SignInCodeError("invalid");
  throw new SignInCodeError("network");
}

export async function signOut() {
  if (MOCK) mockLogout();
  else {
    const { error } = await authClient.signOut();
    if (error) throw new Error(error.message || "Could not sign out.");
  }
  track("signed_out");
  resetIdentity();
  remember(false);
  await clearStemCache();
  window.location.assign("/login");
}
