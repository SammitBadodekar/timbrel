import { DemoShell } from "./DemoShell";

// Browser only: the server HTML is the poster, so the scene's CSS stays out of the page's.
const scene = import.meta.env.SSR ? undefined : () => import("./SplitScene");

export default function SplitDemo({ label }: { label: string }) {
  return <DemoShell title="split" link={{ href: "#practice", label: "See the mixer" }} name="split" label={label} ratio="800 / 500" compactRatio="358 / 460" scene={scene} eager />;
}
