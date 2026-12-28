import { DemoShell } from "./DemoShell";

// Browser only: the server HTML is the poster, so the scene's CSS stays out of the page's.
const scene = import.meta.env.SSR ? undefined : () => import("./LinkScene");

export default function LinkDemo({ label }: { label: string }) {
  return <DemoShell title="link" name="link" label={label} ratio="800 / 420" compactRatio="358 / 384" scene={scene} />;
}
