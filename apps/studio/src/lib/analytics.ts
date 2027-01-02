/**
 * Product analytics (PostHog) and error monitoring (Sentry) for the studio.
 *
 *   initMonitoring(router)  once, before the first render
 *   track(event, props)     a named user action (see EVENTS below)
 *   identify(me)            after /me: ties the session to the account
 *   resetIdentity()         on sign-out
 *
 * Both are off in mock mode and when their build-time key is unset
 * (VITE_POSTHOG_KEY / VITE_SENTRY_DSN), so local dev sends nothing.
 * Never send song titles, file names, lyrics or email addresses as event
 * properties: ids and counts only. The account email lives on the person.
 * PostHog runs cookieless (see the Cookie Policy in apps/web).
 */
import type { PostHog } from "posthog-js";
import * as Sentry from "@sentry/react";
import type { AnyRouter } from "@tanstack/react-router";
import { source } from "./source";

/** Every event the studio sends, so the PostHog schema stays greppable. */
export type AnalyticsEvent =
  // auth
  | "sign_in_started"
  | "sign_in_code_sent"
  | "sign_in_code_failed"
  | "signed_in"
  | "signed_out"
  // library
  | "song_upload_started"
  | "song_upload_completed"
  | "song_upload_failed"
  | "song_upload_cancelled"
  | "song_link_import_started"
  | "separation_started"
  | "separation_cancelled"
  | "separation_retried"
  | "song_deleted"
  | "song_renamed"
  // mixer
  | "mixer_opened"
  | "playback_started"
  | "stem_soloed"
  | "stem_muted"
  | "stem_volume_changed"
  | "loop_set"
  | "loop_toggled"
  | "tempo_changed"
  | "pitch_changed"
  | "metronome_toggled"
  | "count_in_toggled"
  | "lyrics_toggled"
  | "share_link_copied"
  | "export_opened"
  | "export_started"
  | "export_completed"
  | "export_failed"
  // export as short
  | "short_dialog_opened"
  | "short_export_started"
  | "short_export_completed"
  | "short_export_failed"
  | "short_downloaded"
  | "short_shared"
  // billing
  | "paywall_shown"
  | "plan_selected"
  | "checkout_started"
  | "checkout_failed"
  | "checkout_returned"
  | "billing_portal_opened";

type Props = Record<string, string | number | boolean | null | undefined>;

const MOCK = import.meta.env.VITE_MOCK === "1";
const POSTHOG_KEY = MOCK
  ? ""
  : (import.meta.env.VITE_POSTHOG_KEY as string | undefined) || "";
const POSTHOG_HOST =
  (import.meta.env.VITE_POSTHOG_HOST as string | undefined) ||
  "https://us.i.posthog.com";
const SENTRY_DSN = MOCK
  ? ""
  : (import.meta.env.VITE_SENTRY_DSN as string | undefined) || "";
const RELEASE =
  (import.meta.env.VITE_RELEASE as string | undefined) || undefined;

let analyticsOn = false;
let sentryOn = false;

/** Errors that are expected or harmless and only add noise. */
const IGNORED_ERRORS = [
  // A skipped view transition (viewport resize, rapid navigation).
  /Transition was (aborted|skipped)/i,
  /ResizeObserver loop/i,
  // The user cancelled an upload or a fetch was superseded.
  /AbortError/,
  /The operation was aborted/i,
  // Browser extensions and flaky networks.
  /Failed to fetch/i,
  /NetworkError when attempting to fetch/i,
  /Load failed/i,
];

export function initMonitoring(router: AnyRouter) {
  if (SENTRY_DSN && !sentryOn) {
    Sentry.init({
      dsn: SENTRY_DSN,
      release: RELEASE,
      environment: import.meta.env.MODE,
      integrations: [Sentry.tanstackRouterBrowserTracingIntegration(router)],
      // A sample of page loads/navigations for performance; every error.
      tracesSampleRate: 0.1,
      tracePropagationTargets: [/^\/api\//],
      ignoreErrors: IGNORED_ERRORS,
      beforeSend(event) {
        // Request bodies may carry emails or sign-in codes.
        if (event.request) delete event.request.data;
        return event;
      },
    });
    sentryOn = true;
  }
  if (POSTHOG_KEY && !analyticsOn) {
    analyticsOn = true;
    // Its own chunk, so analytics never delays the first paint. Calls made
    // before it loads wait in `queue`.
    void import("posthog-js")
      .then(({ default: posthog }) => {
        posthog.init(POSTHOG_KEY, {
          api_host: POSTHOG_HOST,
          ui_host: "https://us.posthog.com",
          defaults: "2025-05-24",
          // SPA: a $pageview per route change (TanStack Router uses pushState).
          capture_pageview: "history_change",
          capture_pageleave: true,
          autocapture: true,
          person_profiles: "identified_only",
          // The Cookie Policy promises no analytics cookies and no banner:
          // no cookies or storage, visitors are counted by a daily server-side
          // hash. identify() runs on every load (requireAuth) to re-link.
          cookieless_mode: "always",
          disable_session_recording: true,
          disable_surveys: true,
          // Autocapture keeps the clicked element's tag and classes, not its
          // text (song titles, emails); named events carry the meaning.
          mask_all_text: true,
          mask_all_element_attributes: true,
          loaded: (ph) => {
            if (import.meta.env.DEV) ph.debug(false);
          },
        });
        // On every event this page load sends; cookieless, so memory only.
        if (source) posthog.register({ ref: source });
        ph = posthog;
        for (const call of queue.splice(0)) call(posthog);
      })
      .catch(() => {
        analyticsOn = false;
        queue.length = 0;
      });
  }
  if (analyticsOn) instrumentStudio();
}

let ph: PostHog | null = null;
const queue: ((posthog: PostHog) => void)[] = [];
function withPosthog(call: (posthog: PostHog) => void) {
  if (!analyticsOn) return;
  const safe = (posthog: PostHog) => {
    try {
      call(posthog);
    } catch {
      // Analytics must never break the app.
    }
  };
  if (ph) safe(ph);
  else if (queue.length < 100) queue.push(safe);
}

export function track(event: AnalyticsEvent, props: Props = {}) {
  withPosthog((posthog) => posthog.capture(event, props));
}

/** Debounced track for continuous controls (faders, tempo): one event per gesture. */
const timers = new Map<string, number>();
export function trackSettled(
  key: string,
  event: AnalyticsEvent,
  props: Props,
  ms = 900,
) {
  if (!analyticsOn) return;
  window.clearTimeout(timers.get(key));
  timers.set(
    key,
    window.setTimeout(() => {
      timers.delete(key);
      track(event, props);
    }, ms),
  );
}

let identified = "";
export function identify(me: {
  user: { id: string; email: string; name?: string | null };
  plan?: {
    tier?: string;
    period?: string | null;
    status?: string | null;
  } | null;
}) {
  const { user, plan } = me;
  if (sentryOn) Sentry.setUser({ id: user.id });
  if (!analyticsOn || identified === user.id) return;
  identified = user.id;
  withPosthog((posthog) =>
    posthog.identify(user.id, {
      email: user.email,
      name: user.name || undefined,
      plan: plan?.tier,
      billing_period: plan?.period ?? undefined,
      subscription_status: plan?.status ?? undefined,
    }),
  );
}

export function resetIdentity() {
  identified = "";
  if (sentryOn) Sentry.setUser(null);
  withPosthog((posthog) => posthog.reset());
}

export function reportError(error: unknown, context: Props = {}) {
  if (!sentryOn) return;
  Sentry.withScope((scope) => {
    for (const [k, v] of Object.entries(context)) scope.setTag(k, String(v));
    Sentry.captureException(error);
  });
}

// ---------------------------------------------------------------- mixer

/**
 * The mixer's actions live in one zustand store; wrapping them here keeps
 * tracking out of the audio code. Imported lazily so the store (and the
 * audio engine) never load just for analytics.
 */
function instrumentStudio() {
  void import("../store/studioStore").then(({ useStudioStore }) => {
    const s = useStudioStore.getState();
    const songId = () => useStudioStore.getState().detail?.song.id ?? null;
    useStudioStore.setState({
      togglePlay: async () => {
        const was = useStudioStore.getState().playing;
        await s.togglePlay();
        if (!was && useStudioStore.getState().playing)
          track("playback_started", { song_id: songId() });
      },
      setMix: (kind, patch) => {
        s.setMix(kind, patch);
        if (patch.soloed !== undefined)
          track("stem_soloed", { stem: kind, on: patch.soloed });
        if (patch.muted !== undefined)
          track("stem_muted", { stem: kind, on: patch.muted });
        if (patch.gain !== undefined)
          trackSettled(`gain-${kind}`, "stem_volume_changed", {
            stem: kind,
            gain: Math.round(patch.gain * 100) / 100,
          });
      },
      setTempo: (ratio) => {
        s.setTempo(ratio);
        trackSettled("tempo", "tempo_changed", { ratio });
      },
      setSemitones: (value) => {
        s.setSemitones(value);
        trackSettled("pitch", "pitch_changed", { semitones: value });
      },
      setLoop: (loop) => {
        s.setLoop(loop);
        if (loop)
          trackSettled("loop", "loop_set", {
            kind: loop.id?.startsWith("section-") ? "section" : "custom",
            seconds: Math.round(loop.endSec - loop.startSec),
          });
      },
      toggleLoop: () => {
        s.toggleLoop();
        track("loop_toggled", {
          on: !!useStudioStore.getState().project.loops[0]?.enabled,
        });
      },
      toggleMetronome: () => {
        s.toggleMetronome();
        track("metronome_toggled", { on: useStudioStore.getState().metronome });
      },
      toggleCountIn: () => {
        s.toggleCountIn();
        track("count_in_toggled", { on: useStudioStore.getState().countIn });
      },
      openExport: () => {
        s.openExport();
        track("export_opened", { song_id: songId() });
      },
    });
  });
}
