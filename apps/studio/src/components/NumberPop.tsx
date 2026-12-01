import { useLayoutEffect, useRef, type CSSProperties } from "react";
export function NumberPop({ value }: { value: number }) {
  const el = useRef<HTMLSpanElement>(null),
    previous = useRef(value);
  const old = String(previous.current),
    next = String(value),
    changed = previous.current !== value;
  const aligned = old.padStart(next.length, " ");
  useLayoutEffect(() => {
    const node = el.current;
    if (node && previous.current !== value) {
      node.classList.remove("is-animating");
      void node.offsetWidth;
      node.classList.add("is-animating");
    }
    previous.current = value;
  }, [value]);
  return (
    <>
      <span className="sr-only">{value}</span>
      <span
        aria-hidden="true"
        ref={el}
        className="t-digit-group font-mono tabular-nums"
        style={
          {
            "--digit-dir-y": value >= previous.current ? 1 : -1,
          } as CSSProperties
        }
      >
        {[...next].map((digit, i) => (
          <span
            className="t-digit"
            key={i}
            data-same={!changed || aligned[i] === digit}
            data-stagger={
              i >= next.length - 2 ? i - next.length + 3 : undefined
            }
          >
            {digit}
          </span>
        ))}
      </span>
    </>
  );
}
