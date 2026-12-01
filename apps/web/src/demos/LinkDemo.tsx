import { DemoShell } from "./DemoShell";
import Scene from "./LinkScene";

export default function LinkDemo({ label }: { label: string }) {
  return <DemoShell title="link" name="link" label={label} ratio="800 / 420" compactRatio="358 / 384" render={(play) => <Scene play={play} />} />;
}
