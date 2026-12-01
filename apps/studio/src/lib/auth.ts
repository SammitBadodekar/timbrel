import { createAuthClient } from "better-auth/react";
import { emailOTPClient, magicLinkClient } from "better-auth/client/plugins";
import { redirect } from "@tanstack/react-router";
import { api, MOCK, ApiError } from "./api";
import { mockLogin, mockLogout } from "./mock";
// Captures `?plan=yearly|monthly` from the landing page before routing.
import "./billing";
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  basePath: "/api/auth",
  plugins: [magicLinkClient(), emailOTPClient()],
});
export async function requireAuth() {
  try {
    return { me: await api.me() };
  } catch (error) {
    if (
      (error instanceof ApiError && error.status === 401) ||
      (error as { status?: number }).status === 401
    )
      throw redirect({ to: "/login" });
    throw error;
  }
}
export async function signInGoogle() {
  if (MOCK) {
    mockLogin();
    window.location.assign("/");
    return;
  }
  const { error } = await authClient.signIn.social({
    provider: "google",
    callbackURL: "/",
  });
  if (error) throw new Error(error.message || "Could not sign in.");
}
export async function sendMagicLink(email: string) {
  if (MOCK) return;
  const { error } = await authClient.signIn.magicLink({
    email,
    callbackURL: "/",
    errorCallbackURL: "/login",
  });
  if (error) throw new Error(error.message || "Could not send a sign-in link.");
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
    result = await authClient.signIn.emailOtp({ email, otp });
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
  window.location.assign("/login");
}
