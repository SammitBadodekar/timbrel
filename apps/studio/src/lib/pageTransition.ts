/** The library ⇄ mixer page transition (styles: "Song cover flight" in main.css). */
import { useEffect, useState } from "react";

const isSong = (path?: string) => !!path?.startsWith("/songs/");

/** Which way the song's cover flies, for `:active-view-transition-type()`. */
export function transitionTypes({
  fromLocation,
  toLocation,
}: {
  fromLocation?: { pathname: string };
  toLocation: { pathname: string };
}): string[] {
  const from = isSong(fromLocation?.pathname),
    to = isSong(toLocation.pathname);
  return from === to ? [] : [to ? "open-song" : "close-song"];
}

const running = () => {
  try {
    return document.documentElement.matches(":active-view-transition");
  } catch {
    return false; // No support for the selector: never wait.
  }
};
/** Longer than any page transition, in case one never reports its end. */
const GIVE_UP_MS = 1200;

/**
 * False while the page transition that brought this screen in is running.
 * Replacing an element that is part of it makes the browser drop the whole
 * animation, so a loading screen should stay up until this turns true.
 */
export function useTransitionSettled(): boolean {
  const [settled, setSettled] = useState(() => !running());
  useEffect(() => {
    if (settled) return;
    const started = performance.now();
    let raf = requestAnimationFrame(function check() {
      if (running() && performance.now() - started < GIVE_UP_MS) raf = requestAnimationFrame(check);
      else setSettled(true);
    });
    return () => cancelAnimationFrame(raf);
  }, [settled]);
  return settled;
}
