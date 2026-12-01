import { useStudioStore } from "../store/studioStore";
let soundContext: AudioContext | null = null;
export function soundsEnabled() {
  return localStorage.getItem("timbrel-ui-sounds") === "1";
}
export function setSoundsEnabled(enabled: boolean) {
  localStorage.setItem("timbrel-ui-sounds", enabled ? "1" : "0");
  if (enabled) {
    soundContext ??= new AudioContext();
    void soundContext.resume();
  }
}
/** Opt-in only. Feedback never overlays the musician's playing mix. */
export function feedbackSound(kind: "complete" | "delete" | "purchase") {
  if (!soundsEnabled() || useStudioStore.getState().engine?.isPlaying) return;
  soundContext ??= new AudioContext();
  if (soundContext.state !== "running") return;
  const now = soundContext.currentTime;
  const notes =
    kind === "delete"
      ? [392, 261.63]
      : kind === "purchase"
        ? [523.25, 659.25, 783.99]
        : [523.25, 659.25];
  notes.forEach((hz, i) => {
    const osc = soundContext!.createOscillator(),
      gain = soundContext!.createGain(),
      start = now + i * 0.07;
    osc.type = "sine";
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.035, start + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
    osc.connect(gain);
    gain.connect(soundContext!.destination);
    osc.start(start);
    osc.stop(start + 0.15);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  });
}
/** Fly the in-flight work into the persistent job row before the tray closes. */
export function flyJob(from: DOMRect | null, songId: string) {
  if (!from || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    return;
  const row = document.querySelector(
    `[data-song-id="${CSS.escape(songId)}"] .song-art`,
  );
  if (!row) return;
  const to = row.getBoundingClientRect(),
    node = document.createElement("span");
  node.className = "job-flight";
  node.setAttribute("aria-hidden", "true");
  node.style.left = `${from.left + from.width / 2 - 9}px`;
  node.style.top = `${from.top + from.height / 2 - 9}px`;
  document.body.append(node);
  const animation = node.animate(
    [
      { transform: "translate(0, 0) scale(1)", opacity: 1 },
      {
        transform: `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 2 - from.top - from.height / 2}px) scale(0.75)`,
        opacity: 0,
      },
    ],
    { duration: 350, easing: "cubic-bezier(0.22,1,0.36,1)" },
  );
  animation.onfinish = () => node.remove();
}
