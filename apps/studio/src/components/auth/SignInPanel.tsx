import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import {
  MOCK_SIGN_IN_CODE,
  SignInCodeError,
  sendMagicLink,
  signInGoogle,
  verifySignInCode,
  type CodeFailure,
} from "../../lib/auth";
import { MOCK } from "../../lib/api";
import { CodeInput, type CodeInputHandle } from "./CodeInput";
import { useSwap } from "./useSwap";

const RESEND_AFTER_SEC = 60;
/** Mirrors `allowedAttempts` for the emailOTP plugin in apps/api/src/auth.ts. */
const ALLOWED_ATTEMPTS = 5;
/** Legal pages live on the marketing site, not in the studio app. */
const TERMS_URL = "https://timbrel.samz.in/terms";
const PRIVACY_URL = "https://timbrel.samz.in/privacy";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
type Step = "email" | "code";
type CodeStatus = "idle" | "checking" | "accepted" | CodeFailure;

export function SignInPanel({ onSignedIn }: { onSignedIn: () => void }) {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(() =>
    new URLSearchParams(window.location.search).get("error")
      ? "That sign-in link expired or was already used. Send a new one."
      : "",
  );
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<CodeStatus>("idle");
  const [resendAt, setResendAt] = useState(0);
  const [failed, setFailed] = useState(0);
  const emailInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<CodeInputHandle>(null);

  const heading = useSwap(step === "email" ? "Sign in or create an account" : "Check your email");
  const body = useSwap(step);

  // Reserve the email step's height so the headline above never moves.
  const blockRef = useRef<HTMLDivElement>(null);
  const [reserve, setReserve] = useState<number>();
  useLayoutEffect(() => {
    if (body.shown === "email" && blockRef.current && !reserve)
      setReserve(blockRef.current.offsetHeight);
  }, [body.shown, reserve]);

  const returning = useRef(false);
  // Move focus with the swap: the code field after sending, the email after "Change email".
  useEffect(() => {
    if (body.phase !== "") return;
    if (body.shown === "code") codeInput.current?.focus();
    else if (returning.current) emailInput.current?.focus();
    returning.current = false;
  }, [body.shown, body.phase]);

  async function send(isResend: boolean) {
    setSending(true);
    setSendError("");
    try {
      await sendMagicLink(email.trim());
      setResendAt(Date.now() + RESEND_AFTER_SEC * 1000);
      setCode("");
      setStatus("idle");
      setFailed(0);
      if (isResend) codeInput.current?.focus();
      else setStep("code");
    } catch (e) {
      setSendError((e as Error).message || "Couldn't send the email. Try again.");
    } finally {
      setSending(false);
    }
  }

  async function check(value: string) {
    if (status === "checking" || status === "accepted") return;
    setStatus("checking");
    try {
      await verifySignInCode(email.trim(), value);
      setStatus("accepted");
      onSignedIn();
    } catch (e) {
      const reason = e instanceof SignInCodeError ? e.reason : "network";
      setStatus(reason);
      if (reason === "invalid") setFailed((n) => n + 1);
      if (reason !== "network") requestAnimationFrame(() => codeInput.current?.flagError());
    }
  }

  const validEmail = EMAIL_RE.test(email.trim());

  return (
    <div className="auth-form">
      <h2 className="auth-heading" data-step={heading.shown === "Check your email" ? "code" : "email"}>
        <span className={`t-text-swap ${heading.phase}`}>{heading.shown}</span>
      </h2>
      <div
        className="auth-block"
        ref={blockRef}
        style={{ minHeight: reserve }}
      >
        <div className={`auth-block-inner t-text-swap ${body.phase}`}>
          {body.shown === "email" ? (
            <>
              <button
                type="button"
                className="auth-btn is-primary auth-google"
                onClick={() => void signInGoogle().catch((e: Error) => setSendError(e.message))}
              >
                <GoogleG />
                Continue with Google
              </button>
              <div className="auth-divider">
                <span>or use email</span>
              </div>
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  if (validEmail && !sending) void send(false);
                }}
              >
                <label className="auth-label" htmlFor="email">
                  Email address
                </label>
                <input
                  ref={emailInput}
                  id="email"
                  className="auth-input"
                  type="email"
                  autoComplete="email"
                  placeholder="you@email.com"
                  value={email}
                  aria-describedby={sendError ? "email-help send-error" : "email-help"}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <p className="auth-help" id="email-help">
                  We’ll send a six-digit code and a sign-in link
                </p>
                <button
                  type="submit"
                  className="auth-btn is-secondary auth-send"
                  disabled={!validEmail || sending}
                  aria-disabled={!validEmail || sending}
                >
                  {sending ? "Sending…" : "Send sign-in code"}
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              </form>
              <p className="auth-send-error" id="send-error" role="alert">
                {sendError}
              </p>
              <p className="auth-legal">
                By continuing you agree to the{" "}
                <a href={TERMS_URL} target="_blank" rel="noopener noreferrer">
                  Terms
                </a>{" "}
                and{" "}
                <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
                  Privacy Policy
                </a>
              </p>
            </>
          ) : (
            <>
              <p className="auth-sent">
                Sent to <strong className="ph-mask">{email.trim()}</strong>
                <span aria-hidden="true"> · </span>
                <button
                  type="button"
                  className="auth-link"
                  onClick={() => {
                    setStatus("idle");
                    setCode("");
                    returning.current = true;
                    setStep("email");
                  }}
                >
                  Change email
                </button>
              </p>
              <label className="auth-label auth-code-label" htmlFor="sign-in-code">
                Type or paste the six-digit code
              </label>
              <CodeInput
                ref={codeInput}
                value={code}
                onChange={(v) => {
                  setCode(v);
                  if (status !== "checking" && status !== "accepted" && status !== "idle")
                    setStatus("idle");
                }}
                onComplete={(v) => void check(v)}
                invalid={status === "invalid" || status === "expired" || status === "too-many"}
                busy={status === "checking" || status === "accepted"}
                describedBy="code-status"
              />
              <CodeStatusLine
                status={status}
                attemptsLeft={Math.max(0, ALLOWED_ATTEMPTS - failed)}
                onRetry={() => void check(code)}
              />
              <Resend
                resendAt={resendAt}
                force={status === "expired" || status === "too-many"}
                sending={sending}
                onResend={() => void send(true)}
              />
              <p className="auth-footnote">Or tap the sign-in link in that email</p>
              {sendError && (
                <p className="auth-send-error" role="alert">
                  {sendError}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {MOCK && (
        <p className="auth-demo tb-mono">
          LOCAL DEMO · GOOGLE SIGNS IN INSTANTLY · CODE {MOCK_SIGN_IN_CODE}
        </p>
      )}
    </div>
  );
}

const STATUS_TEXT: Record<Exclude<CodeStatus, "idle" | "network">, string> = {
  checking: "Checking code…",
  accepted: "Signed in",
  invalid: "That code didn’t match. Try again.",
  expired: "That code expired. Send a new one.",
  "too-many": "Too many tries. Send a new code.",
};

/** Filled disc with a dark "!" (01c): the error mark, distinct from the ring. */
function AlertDisc() {
  return (
    <svg className="status-icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="8" fill="currentColor" />
      <rect x="7" y="4" width="2" height="6" rx="0.9" fill="#0B0B0A" />
      <circle cx="8" cy="12" r="1" fill="#0B0B0A" />
    </svg>
  );
}

/**
 * Status row, 12 px under the ring (01c). Only takes space once there is
 * something to say, so 01b's resend row sits 12 px under the cells.
 */
function CodeStatusLine({
  status,
  attemptsLeft,
  onRetry,
}: {
  status: CodeStatus;
  attemptsLeft: number;
  onRetry: () => void;
}) {
  const busy = status === "checking" || status === "accepted";
  return (
    <div className="code-status" id="code-status" role="status" aria-live="polite" data-status={status}>
      {status === "idle" ? null : (
        <>
          <span className="code-status-msg">
            {busy ? (
              <svg className="status-icon" data-accepted={status === "accepted"} viewBox="0 0 16 16" aria-hidden="true">
                <circle className="status-arc" cx="8" cy="8" r="5.5" />
                <path className="status-check" d="M4.6 8.3 7 10.6l4.4-5" />
              </svg>
            ) : (
              <AlertDisc />
            )}
            {status === "network" ? (
              <span>
                Couldn’t check the code ·{" "}
                <button type="button" className="auth-link" onClick={onRetry}>
                  Try again
                </button>
              </span>
            ) : (
              <span className={status === "checking" ? "status-shimmer" : undefined}>
                {STATUS_TEXT[status]}
              </span>
            )}
          </span>
          {status === "invalid" && attemptsLeft > 0 && (
            <span className="code-status-attempts">
              {attemptsLeft} {attemptsLeft === 1 ? "attempt" : "attempts"} left
            </span>
          )}
        </>
      )}
    </div>
  );
}

/** Stable 32 px row: "Resend code in 0:42" becomes an underlined "Resend code" in place. */
function Resend({
  resendAt,
  force,
  sending,
  onResend,
}: {
  resendAt: number;
  force: boolean;
  sending: boolean;
  onResend: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (left <= 0) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [left, resendAt]);
  const ready = left === 0 || force;
  return (
    <div className="auth-resend">
      {ready ? (
        <button type="button" className="auth-link auth-resend-link" onClick={onResend} disabled={sending}>
          {sending ? "Sending…" : "Resend code"}
        </button>
      ) : (
        <span className="auth-resend-wait">
          Resend code in <span className="auth-resend-time">{`${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</span>
        </span>
      )}
      <span className="sr-only" aria-live="polite">
        {ready ? "You can send a new code now." : ""}
      </span>
    </div>
  );
}

function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285f4" d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4c-.2 1.3-1 2.4-2 3.1v2.6h3.3c1.9-1.8 2.9-4.4 2.9-7.6" />
      <path fill="#34a853" d="M12 22c2.7 0 5-.9 6.7-2.5l-3.3-2.6c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3v2.6C4.7 19.7 8.1 22 12 22" />
      <path fill="#fbbc05" d="M6.4 13.8a6 6 0 0 1 0-3.6V7.6H3a10 10 0 0 0 0 8.8z" />
      <path fill="#ea4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3 7.6l3.4 2.6C7.2 7.8 9.4 6 12 6" />
    </svg>
  );
}
