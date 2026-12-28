import { DemoShell } from "./DemoShell";

// Browser only: the server HTML is the poster, so the scene's CSS stays out of the page's.
const scene = import.meta.env.SSR ? undefined : () => import("./PracticeScene");

export default function PracticeDemo({ label }: { label: string }) {
  return <DemoShell title="practice" name="practice" label={label} ratio="800 / 500" compactRatio="358 / 400" scene={scene} />;
}
