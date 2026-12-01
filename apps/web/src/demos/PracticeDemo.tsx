import { DemoShell } from "./DemoShell";
import Scene from "./PracticeScene";

export default function PracticeDemo({ label }: { label: string }) {
  return <DemoShell title="practice" name="practice" label={label} ratio="800 / 500" compactRatio="358 / 400" render={(mode) => <Scene mode={mode} />} />;
}
