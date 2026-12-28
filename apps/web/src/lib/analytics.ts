/**
 * Landing-page analytics (PostHog, cookieless) and error reports (Sentry).
 * Keys are build-time PUBLIC_* env; unset (local dev) means nothing loads.
 * Both libraries load once the page has loaded and is idle, so they never
 * compete with first paint, the fonts or the demos for bandwidth.
 *
 * Events: $pageview / $pageleave, cta_clicked {location, plan}, pricing_period_toggled,
 * faq_opened {question}, section_viewed {section}. PostHog's cookieless
 * mode sets no cookies or storage, matching the Cookie Policy.
 */
const POSTHOG_KEY = import.meta.env.PUBLIC_POSTHOG_KEY as string | undefined;
const POSTHOG_HOST = (import.meta.env.PUBLIC_POSTHOG_HOST as string | undefined) || "https://us.i.posthog.com";
const SENTRY_DSN = import.meta.env.PUBLIC_SENTRY_DSN as string | undefined;
const RELEASE = import.meta.env.PUBLIC_RELEASE as string | undefined;

type Props = Record<string, string | number | boolean | null>;
type Capture = (event: string, props?: Props) => void;

const queued: [string, Props][] = [];
let capture: Capture = (event, props = {}) => {
  if (POSTHOG_KEY && queued.length < 50) queued.push([event, props]);
};
const track: Capture = (event, props) => capture(event, props);

function sectionOf(el: Element) {
  const section = el.closest("section, header, footer");
  if (!section) return "page";
  if (section.id) return section.id;
  if (section.matches("header")) return "nav";
  if (section.matches("footer")) return "footer";
  return section.classList[0] ?? "section";
}

function wireEvents() {
  document.addEventListener(
    "click",
    (e) => {
      const link = (e.target as Element | null)?.closest<HTMLAnchorElement>("a[href]");
      if (!link) return;
      let url: URL;
      try {
        url = new URL(link.href);
      } catch {
        return;
      }
      if (!url.hostname.startsWith("studio.")) return;
      track("cta_clicked", {
        location: sectionOf(link),
        label: (link.textContent || "").trim().slice(0, 60),
        plan: url.searchParams.get("plan"),
      });
    },
    { capture: true },
  );
  document.querySelectorAll<HTMLInputElement>('input[name="period"]').forEach((input) =>
    input.addEventListener("change", () => track("pricing_period_toggled", { period: input.value })),
  );
  document.querySelectorAll<HTMLDetailsElement>("details.faq-item").forEach((item, i) =>
    item.addEventListener("toggle", () => {
      // The first answer starts open; only count a reader's own opens.
      if (!item.open) return;
      track("faq_opened", {
        index: i,
        question: (item.querySelector("summary")?.textContent || "").trim().slice(0, 120),
      });
    }),
  );
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          io.unobserve(entry.target);
          track("section_viewed", { section: entry.target.id });
        }
      },
      { threshold: 0.35 },
    );
    document.querySelectorAll("section[id]").forEach((s) => io.observe(s));
  }
}

async function load() {
  if (SENTRY_DSN) {
    const { init } = await import("./sentry");
    init({
      dsn: SENTRY_DSN,
      release: RELEASE,
      environment: import.meta.env.MODE,
      tracesSampleRate: 0,
      ignoreErrors: [/ResizeObserver loop/i, /AbortError/, /Transition was (aborted|skipped)/i],
    });
  }
  if (POSTHOG_KEY) {
    const { default: posthog } = await import("posthog-js");
    posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      ui_host: "https://us.posthog.com",
      defaults: "2025-05-24",
      cookieless_mode: "always",
      person_profiles: "identified_only",
      capture_pageview: true,
      capture_pageleave: true,
      autocapture: true,
      disable_session_recording: true,
      disable_surveys: true,
    });
    capture = (event, props) => {
      try {
        posthog.capture(event, props);
      } catch {
        // Analytics must never break the page.
      }
    };
    for (const [event, props] of queued.splice(0)) capture(event, props);
  }
}

if (POSTHOG_KEY || SENTRY_DSN) {
  if (POSTHOG_KEY) wireEvents();
  const start = () => void load().catch(() => {});
  const whenIdle = () => {
    if ("requestIdleCallback" in window) requestIdleCallback(start, { timeout: 3000 });
    else setTimeout(start, 1500);
  };
  if (document.readyState === "complete") whenIdle();
  else window.addEventListener("load", whenIdle, { once: true });
}
