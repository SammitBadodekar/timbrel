import { useLayoutEffect, useRef } from "react";
export function SuccessCheck({ small = false }: { small?: boolean }) {
  const node = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = node.current;
    if (!el) return;
    const path = el.querySelector("path")!;
    const length = Math.ceil(path.getTotalLength());
    path.style.strokeDasharray = String(length);
    path.style.strokeDashoffset = String(length);
    el.dataset.state = "out";
    void el.offsetWidth;
    el.dataset.state = "in";
  }, []);
  return (
    <div className={small ? "small-success" : "success-orbit"}>
      <span
        ref={node}
        className="t-success-check"
        data-state="out"
        aria-hidden="true"
      >
        <svg
          width={small ? 18 : 30}
          height={small ? 18 : 30}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m5 12 4 4 10-10" />
        </svg>
      </span>
    </div>
  );
}
