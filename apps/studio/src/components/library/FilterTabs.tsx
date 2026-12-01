import { useEffect, useLayoutEffect, useRef } from "react";

export interface FilterTab<T extends string> {
  id: T;
  label: string;
  count?: number;
}

/**
 * transitions.dev "tabs-sliding": one absolutely positioned pill measured from
 * the active tab. First paint (and resize) place it with no transition so it
 * never slides in from x=0.
 */
export function FilterTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: FilterTab<T>[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  const bar = useRef<HTMLDivElement>(null),
    pill = useRef<HTMLSpanElement>(null),
    placed = useRef(false);
  useLayoutEffect(() => {
    const place = (animate: boolean) => {
      const active = bar.current?.querySelector<HTMLElement>(
        `[data-tab="${value}"]`,
      );
      const p = pill.current;
      if (!active || !p) return;
      if (!animate) p.style.transition = "none";
      p.style.width = `${active.offsetWidth}px`;
      p.style.transform = `translateX(${active.offsetLeft}px)`;
      if (!animate) {
        void p.offsetWidth;
        p.style.transition = "";
      }
    };
    place(placed.current);
    // On narrow screens the row scrolls: bring a newly chosen tab into view.
    if (placed.current)
      bar.current
        ?.querySelector<HTMLElement>(`[data-tab="${value}"]`)
        ?.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
        });
    placed.current = true;
    const observer = new ResizeObserver(() => place(false));
    if (bar.current) observer.observe(bar.current);
    return () => observer.disconnect();
  }, [value, tabs]);
  // Edge fades only on the side that has more tabs to scroll to.
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      el.toggleAttribute("data-fade-start", el.scrollLeft > 1);
      el.toggleAttribute("data-fade-end", el.scrollLeft < max - 1);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);
  function onKeyDown(e: React.KeyboardEvent) {
    const i = tabs.findIndex((t) => t.id === value);
    const next =
      e.key === "ArrowRight"
        ? (i + 1) % tabs.length
        : e.key === "ArrowLeft"
          ? (i - 1 + tabs.length) % tabs.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tabs.length - 1
              : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(tabs[next]!.id);
    bar.current
      ?.querySelector<HTMLElement>(`[data-tab="${tabs[next]!.id}"]`)
      ?.focus();
  }
  return (
    <div
      ref={bar}
      className="lib-tabs"
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
    >
      <span ref={pill} className="lib-tabs-pill" aria-hidden="true" />
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          data-tab={t.id}
          aria-selected={t.id === value}
          tabIndex={t.id === value ? 0 : -1}
          className="lib-tab"
          data-empty={t.count === 0 || undefined}
          onClick={() => onChange(t.id)}
        >
          {t.label}
          {t.count !== undefined && (
            <span className="lib-tab-count">{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
