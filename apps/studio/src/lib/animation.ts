import { useEffect, useRef } from "react";
import { useStudioStore } from "../store/studioStore";
/** One shared rAF. Consumers mutate refs, canvases or text nodes, never React
 * state at frame rate. Smoothed visuals chase the audio clock at 8% per frame. */
const listeners = new Set<(time: number, visual: number) => void>();
let frame = 0,
  visual = 0,
  lastSong = "",
  lastTime = 0;
const reduced = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function tick() {
  const state = useStudioStore.getState();
  state.tick();
  const time = state.engine?.currentTime || 0;
  const song = state.songId || "";
  if (
    song !== lastSong ||
    Math.abs(time - lastTime) > 0.5 ||
    reduced() ||
    !state.playing
  )
    visual = time;
  else visual += (time - visual) * 0.08;
  lastSong = song;
  lastTime = time;
  listeners.forEach((listener) => listener(time, visual));
  frame = listeners.size ? requestAnimationFrame(tick) : 0;
}
export function useClock(listener: (time: number, visual: number) => void) {
  const ref = useRef(listener);
  ref.current = listener;
  useEffect(() => {
    const callback = (time: number, visual: number) =>
      ref.current(time, visual);
    listeners.add(callback);
    if (!frame) frame = requestAnimationFrame(tick);
    return () => {
      listeners.delete(callback);
      if (!listeners.size) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
  }, []);
}
/** Replay-safe, interruptible status text swap from transitions.dev. */
const swaps = new WeakMap<
  HTMLElement,
  { next: string; timer: ReturnType<typeof setTimeout> }
>();
export function swapText(node: HTMLElement, next: string) {
  const active = swaps.get(node);
  if (active?.next === next || (!active && node.textContent === next)) return;
  if (active) clearTimeout(active.timer);
  if (reduced()) {
    node.textContent = next;
    return;
  }
  node.classList.add("is-exit");
  const timer = setTimeout(() => {
    node.textContent = next;
    node.classList.remove("is-exit");
    node.classList.add("is-enter-start");
    void node.offsetWidth;
    node.classList.remove("is-enter-start");
    swaps.delete(node);
  }, 150);
  swaps.set(node, { next, timer });
}
