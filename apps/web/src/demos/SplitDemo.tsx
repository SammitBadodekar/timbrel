import { DemoShell } from "./DemoShell";
import Scene from "./SplitScene";

export default function SplitDemo({ label }: { label: string }) {
  return <DemoShell title="split" link={{ href: "#practice", label: "See the mixer" }} name="split" label={label} ratio="800 / 500" compactRatio="358 / 460" render={(mode) => <Scene mode={mode} />} />;
}
