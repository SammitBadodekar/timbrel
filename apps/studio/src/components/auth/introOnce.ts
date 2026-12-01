const INTRO_KEY = "timbrel:prism-intro";

/** The prism entrance runs once per session, whichever hero layout shows it. */
export function shouldPlayIntro() {
  try {
    if (sessionStorage.getItem(INTRO_KEY)) return false;
    sessionStorage.setItem(INTRO_KEY, "1");
  } catch {
    /* storage blocked: play it, it only costs a second */
  }
  return true;
}
