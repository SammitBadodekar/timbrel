import "./chordName.css";

/**
 * Renders chord / key names with a real flat (♭) and sharp (♯) from Noto
 * Music at 1.0× and raised 0.12em (C3), so they stay legible beside Geist
 * Mono or Inter Tight at 10–30 px. Accepts "Db", "D♭", "Bbm", "B♭m", "F#m7",
 * "E♭ maj" etc. Text content stays "D♭maj"-style so it reads and copies right.
 */
export function ChordName({
  name,
  className,
  mono = true,
}: {
  name: string;
  className?: string;
  mono?: boolean;
}) {
  const m = name.match(/^([A-G])(♭|b|♯|#)?(.*)$/);
  if (!m) return <span className={className}>{name}</span>;
  const [, root, acc, rest] = m;
  const flat = acc === "♭" || acc === "b";
  return (
    <span
      className={className ? `tb-chord ${className}` : "tb-chord"}
      style={{ fontFamily: mono ? "var(--font-mono)" : undefined }}
    >
      {root}
      {acc && <span className="tb-acc">{flat ? "♭" : "♯"}</span>}
      {rest && <span style={{ whiteSpace: "pre" }}>{rest}</span>}
    </span>
  );
}
