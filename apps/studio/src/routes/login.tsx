import { useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Logo } from "../components/brand/Logo";
import { PrismHero } from "../components/auth/PrismHero";
import { PrismStrip } from "../components/auth/PrismStrip";
import { PHONE_QUERY, STACKED_QUERY, useMediaQuery } from "../components/auth/useMediaQuery";
import { SignInPanel } from "../components/auth/SignInPanel";
import "../assets/screens/auth.css";

export const Route = createFileRoute("/login")({ component: Login });

/** Spinner→check runs 250 ms; hold it a beat, then slide 8 px into the Library. */
const ACCEPT_HOLD_MS = 420;
const LEAVE_MS = 250;

function Login() {
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const timers = useRef<number[]>([]);
  // Phone: compact strip above the form (first in DOM, so reading and tab order
  // match what you see). Tablet portrait: form, then the full hero below it.
  const phone = useMediaQuery(PHONE_QUERY);
  const stacked = useMediaQuery(STACKED_QUERY);

  const onSignedIn = () => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      void navigate({ to: "/" });
      return;
    }
    timers.current.push(
      window.setTimeout(() => setLeaving(true), ACCEPT_HOLD_MS),
      window.setTimeout(() => void navigate({ to: "/" }), ACCEPT_HOLD_MS + LEAVE_MS),
    );
  };

  return (
    <main
      className={`auth-page${leaving ? " is-leaving" : ""}`}
      data-layout={phone ? "phone" : stacked ? "stacked" : "split"}
    >
      <header className="auth-logo">
        <Logo size={24} />
      </header>
      {phone && (
        <aside className="auth-hero is-strip">
          <PrismStrip />
        </aside>
      )}
      <section className="auth-col" aria-labelledby="auth-title">
        <h1 className="auth-title" id="auth-title">
          Hear every <span className="tb-display">part.</span>
        </h1>
        <p className="auth-lede">
          Separate vocals, drums, bass and more. Choose up to 12 stems per song from 60
          instruments. Your first song is free, no card needed.
        </p>
        <SignInPanel onSignedIn={onSignedIn} />
      </section>
      {!phone && (
        <aside className="auth-hero">
          <PrismHero fit={stacked ? "width" : "contain"} />
        </aside>
      )}
    </main>
  );
}
