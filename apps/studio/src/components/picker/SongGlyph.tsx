/**
 * The picker's 28 px song mark (board 03 "Cover · glyph"): a mono dot field,
 * one column per beat of a tiny waveform, seeded from the file so each song
 * keeps its own shape. Same idea as the Library's not-separated cover.
 */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function SongGlyph({ seed }: { seed: string }) {
  const h = hash(seed);
  const cols = [0, 1, 2, 3, 4].map((i) => {
    const base = [3, 4, 5, 4, 3][i]!;
    const wobble = ((h >>> (i * 3)) & 3) - 1; // -1..2
    return Math.max(2, Math.min(5, base + (wobble > 1 ? 0 : wobble)));
  });
  return (
    <span className="pk-glyph" aria-hidden="true">
      <svg width="28" height="28" viewBox="0 0 28 28">
        {cols.flatMap((n, i) =>
          Array.from({ length: n }, (_, j) => (
            <circle
              key={`${i}-${j}`}
              cx={4.5 + i * 5}
              cy={14 + (j - (n - 1) / 2) * 4.6}
              r={1.5}
              fill="#D8D4CC"
            />
          )),
        )}
      </svg>
    </span>
  );
}
