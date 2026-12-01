import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import "./shell.css";

/**
 * The host for one landing demo.
 *
 * - Before hydration the island's server HTML is the demo's poster (a still
 *   of its result, filmed from the scene), so the first paint already shows
 *   the story's payoff. After hydration the scene mounts on that same poster.
 * - On a wide screen the story plays once when the stage is at least half in
 *   view, then holds its end frame. On a phone the poster (the key state)
 *   stays until someone taps "Play demo".
 * - Its control is one ghost pill in a 44px strip at the top of the
 *   preview, outside the faux UI: "Play <name> demo", then "Replay". A tap
 *   lights it for 150ms. Replay fades the stage out, remounts the scene at
 *   the start of its story and fades it back in, so the return to the first
 *   frame has a cause. An optional link (Split's "See the mixer →") sits
 *   beside it.
 * - Reduced motion: the poster, and no control.
 */
export function DemoShell({
  name,
  title,
  label,
  ratio,
  compactRatio,
  render,
  link,
}: {
  name: string;
  /** The demo's name in its control: "Play split demo". */
  title: string;
  label: string;
  ratio: string;
  compactRatio: string;
  render: (play: boolean) => ReactNode;
  link?: { href: string; label: string };
}) {
  const [mounted, setMounted] = useState(false);
  const [run, setRun] = useState(0);
  const [hidden, setHidden] = useState(false);
  const [reduced, setReduced] = useState(false);
  const [flash, setFlash] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const runRef = useRef(0);
  runRef.current = run;

  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const start = useCallback(() => {
    setHidden(true);
    window.setTimeout(() => {
      setRun((r) => r + 1);
      setHidden(false);
    }, 160);
  }, []);

  // Wide screens: play once the stage is half in view. Phones wait for a tap.
  useEffect(() => {
    if (!mounted || reduced) return;
    const el = host.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const phone = window.matchMedia("(max-width: 631px)");
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry!.isIntersecting || runRef.current > 0 || phone.matches) return;
        io.disconnect();
        start();
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [mounted, reduced, start]);

  const playing = run > 0;
  const press = () => {
    setFlash(true);
    window.setTimeout(() => setFlash(false), 150);
    start();
  };
  const controls = (
    <div className="tb-demo-controls" data-reduced={reduced || undefined}>
      <button type="button" className="tb-demo-btn" data-flash={flash || undefined} onClick={press} disabled={!mounted}>
        {playing ? (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5Z" />
          </svg>
        )}
        {playing ? "Replay" : `Play ${title} demo`}
      </button>
      {link && (
        <a className="tb-demo-link" href={link.href}>
          {link.label}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14" />
            <path d="m12 5 7 7-7 7" />
          </svg>
        </a>
      )}
    </div>
  );
  return (
    <div className="tb-demo" data-demo={name}>
      {controls}
      <div ref={host} className="tb-demo-stage" data-hidden={hidden || undefined} role="img" aria-label={label}>
        {mounted ? (
          <div key={run}>{render(playing)}</div>
        ) : (
          <div
            className="tb-placeholder"
            style={{ ["--ratio" as string]: ratio, ["--ratio-compact" as string]: compactRatio }}
          >
            <picture>
              <source media="(max-width: 631px)" srcSet={`/demos/${name}-compact.webp`} />
              <img src={`/demos/${name}-wide.webp`} alt="" decoding="async" />
            </picture>
          </div>
        )}
      </div>
    </div>
  );
}
