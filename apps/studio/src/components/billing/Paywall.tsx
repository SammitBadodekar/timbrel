/**
 * Paywall (board 06) and the checkout outcomes (motion spec 05 · Billing).
 *
 * Opened by a 402 from Separate (it carries the pending song + stems and
 * resumes them after checkout), by Upgrade on the plan card, or by `?plan=`
 * from the landing page. Yearly is preselected. Checkout leaves for the
 * provider; `/billing/return` reopens this dialog with the outcome:
 *   canceled  → "Checkout canceled", selection kept, focus on the CTA
 *   failed    → "Payment didn't go through", CTA "Try again"
 *   confirming→ polls /me until the plan is Pro, then success-check, the
 *               pending split joins the queue, the modal closes (150 ms) and
 *               focus moves to the queued row (from Separate) or the plan
 *               card (from Upgrade).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Check, CircleSlash, LoaderCircle, Pause, Play, X } from "lucide-react";
import { STEM_LABELS, type StemKind } from "@core/stems";
import type { BillingPeriod } from "@core/web";
import { api, ApiError, MOCK } from "../../lib/api";
import type { SongSummary } from "../../lib/api-types";
import {
  clearCheckoutContext,
  clearPlanPreference,
  periodName,
  priceLabel,
  saveCheckoutContext,
  shortDate,
  usePaywall,
  usePlan,
  yearlyPerMonth,
  yearlySaving,
  type PendingSplit,
} from "../../lib/billing";
import { feedbackSound } from "../../lib/feedback";
import { formatTime } from "../../lib/format";
import { meQuery, queryClient, songsQuery } from "../../lib/queries";
import { stemColor } from "../../lib/stemColors";
import { SuccessCheck } from "../SuccessCheck";
import { GeneratedCover } from "../covers/GeneratedCover";
import { SongCover } from "../covers/SongCover";
import { StemStrip } from "../library/SongCard";
import { SheetHandle } from "../library/SheetHandle";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { useStemPreview } from "./useStemPreview";
import "../../assets/screens/billing.css";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const PERIODS: BillingPeriod[] = ["yearly", "monthly"];
const INCLUDES: [string[], string[]] = [
  ["Up to 12 stems, 60 instruments", "MP3, WAV, FLAC, M4A uploads"],
  ["Practice mixer: loop, tempo, pitch", "Export every stem", "Failed splits never count"],
];
const shortStem = (k: StemKind) =>
  (STEM_LABELS[k] || k).replace(/ guitar$/i, " gtr").replace(/^Other.*/, "Other");
const stemsText = (stems: readonly StemKind[]) => {
  const n = stems.filter((k) => k !== "other").length;
  return `${n} ${n === 1 ? "stem" : "stems"}`;
};

// ---------------------------------------------------------------- your song

function SongPanel({ song, active }: { song: SongSummary; active: boolean }) {
  const p = useStemPreview(song.id, active);
  const progress = p.duration ? Math.min(1, p.time / p.duration) : 0;
  const meta = p.solo ? `Soloing ${shortStem(p.solo).toLowerCase()}` : "Full mix";
  const stems = p.stems.length ? p.stems : song.stems;
  return (
    <section className="bw-song" aria-label="Your song">
      <div className="bw-stage" aria-hidden="true">
        <SongCover song={song} className="bw-stage-art" />
      </div>
      <div className="bw-cover">
        <SongCover song={song} className="bw-cover-art" />
        <button
          type="button"
          className="bw-play"
          onClick={p.toggle}
          disabled={!p.ready}
          aria-label={p.playing ? `Pause ${song.title}` : `Play ${song.title}`}
        >
          {p.playing ? (
            <Pause size={16} fill="currentColor" strokeWidth={0} />
          ) : (
            <Play size={16} fill="currentColor" strokeWidth={0} />
          )}
        </button>
        <span className="bw-cover-progress" aria-hidden="true">
          <i style={{ transform: `scaleX(${progress})` }} />
        </span>
      </div>
      <StemStrip stems={song.stems} />
      <div className="bw-song-title">
        <p className="bw-song-name">
          {song.title}
          {song.artist ? ` · ${song.artist}` : ""}
        </p>
        <p className="bw-song-meta" aria-live="polite">
          {meta}
        </p>
        <p className="bw-song-note">Stays in your library on Free</p>
      </div>
      <div className="bw-solos">
        <p className="bw-solos-label">Solo a part to hear it alone</p>
        <div className="bw-solo-grid" role="group" aria-label="Solo a part">
          {stems.map((k) => (
            <button
              key={k}
              type="button"
              className="bw-solo"
              aria-pressed={p.solo === k}
              disabled={!p.ready}
              onClick={() => {
                p.setSolo(p.solo === k ? null : k);
                if (!p.playing) p.toggle();
              }}
            >
              <i style={{ background: stemColor(k) }} />
              {shortStem(k)}
            </button>
          ))}
        </div>
      </div>
      <div className="bw-transport" aria-hidden="true">
        <span className="bw-track">
          <i style={{ transform: `scaleX(${progress})` }} />
        </span>
        <span className="bw-time tb-mono">
          {formatTime(p.time)} / {formatTime(p.duration)}
        </span>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- plan radios

function PlanOptions({
  period,
  onChange,
  disabled,
}: {
  period: BillingPeriod;
  onChange: (p: BillingPeriod) => void;
  disabled: boolean;
}) {
  const group = useRef<HTMLDivElement>(null),
    ring = useRef<HTMLSpanElement>(null),
    placed = useRef(false);
  // transitions.dev "tabs-sliding": the selection ring slides between rows.
  useLayoutEffect(() => {
    const row = group.current?.querySelector<HTMLElement>(`[data-period="${period}"]`);
    const r = ring.current;
    if (!row || !r) return;
    if (!placed.current) r.style.transition = "none";
    r.style.height = `${row.offsetHeight}px`;
    r.style.transform = `translateY(${row.offsetTop}px)`;
    if (!placed.current) {
      void r.offsetWidth;
      r.style.transition = "";
      placed.current = true;
    }
  }, [period]);
  const move = (e: React.KeyboardEvent) => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const next = period === "yearly" ? "monthly" : "yearly";
    onChange(next);
    group.current?.querySelector<HTMLElement>(`[data-period="${next}"]`)?.focus();
  };
  return (
    <div
      ref={group}
      className="bw-plans"
      role="radiogroup"
      aria-label="Billing period"
      onKeyDown={move}
    >
      <span ref={ring} className="bw-ring" aria-hidden="true" />
      {PERIODS.map((p) => {
        const on = p === period;
        return (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            data-period={p}
            className="bw-option"
            disabled={disabled}
            onClick={() => onChange(p)}
          >
            <span className="bw-radio" aria-hidden="true">
              <i />
            </span>
            <span className="bw-option-copy">
              <span className="bw-option-row">
                <span className="bw-option-name">{periodName(p)}</span>
                {p === "yearly" && <span className="bw-badge">Save {yearlySaving()}%</span>}
              </span>
              <span className="bw-option-line">
                {p === "yearly" ? `${yearlyPerMonth()} a month, billed yearly` : "Billed monthly"}
              </span>
            </span>
            <span className="bw-price">
              <span className="bw-amount">{priceLabel(p)}</span>
              <span className="bw-unit">/ {p === "yearly" ? "year" : "month"}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- pending row

function PendingRow({ pending, state }: { pending: PendingSplit; state: "waiting" | "kept" | "queued" }) {
  return (
    <div className="bw-pending">
      <GeneratedCover id={pending.songId} stems={[]} mono className="bw-pending-art" />
      <p>
        {pending.title} · {stemsText(pending.stems)}{" "}
        {state === "waiting"
          ? "will join the separation queue after checkout"
          : state === "kept"
            ? "kept"
            : "· Queued"}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- dialog

export function Paywall() {
  const s = usePaywall();
  const { plan } = usePlan();
  const { data: list } = useQuery(songsQuery);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const focusTarget = useRef<string | null>(null);
  const cta = useRef<HTMLButtonElement>(null);
  const confirming = s.open && s.outcome === "confirming";
  const me = useQuery({
    ...meQuery,
    staleTime: confirming ? 0 : 10_000,
    refetchInterval: confirming ? 1500 : false,
  });

  // The provider's answer reached the API: Pro is live.
  const confirmed = useRef(false);
  useEffect(() => {
    if (!confirming || confirmed.current || me.data?.plan.tier !== "pro") return;
    confirmed.current = true;
    const pending = usePaywall.getState().pending;
    usePaywall.setState({ outcome: "confirmed" });
    feedbackSound("purchase");
    clearCheckoutContext();
    clearPlanPreference();
    void (async () => {
      if (pending) {
        try {
          const r = await api.separate(pending.songId, pending.stems);
          queryClient.setQueryData(meQuery.queryKey, (old) => (old ? { ...old, plan: r.plan } : old));
        } catch (e) {
          // Already queued (e.g. resumed in another tab) is fine.
          if (!(e instanceof ApiError && e.status === 409)) setError((e as Error).message);
        }
        await queryClient.invalidateQueries({ queryKey: ["songs"] });
        focusTarget.current = `.lib-jobrow[data-song-id="${CSS.escape(pending.songId)}"]`;
      } else focusTarget.current = ".tb-plan";
      void queryClient.invalidateQueries({ queryKey: ["me"] });
      window.setTimeout(
        () => {
          confirmed.current = false;
          usePaywall.setState({ open: false, outcome: null, pending: null });
        },
        reduced() ? 0 : 600,
      );
    })();
  }, [confirming, me.data]);

  // Confirmation can lag behind the redirect; after 20 s say so plainly.
  useEffect(() => {
    if (!confirming) return;
    const t = window.setTimeout(() => usePaywall.setState({ outcome: "slow" }), 20_000);
    return () => window.clearTimeout(t);
  }, [confirming]);

  useEffect(() => {
    if (!s.open) {
      setBusy(false);
      setError("");
    }
  }, [s.open]);

  const songs = list?.songs ?? [];
  const freeSong =
    songs
      .filter((x) => x.status === "ready" && x.id !== s.pending?.songId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;

  async function checkout() {
    setBusy(true);
    setError("");
    saveCheckoutContext({ period: s.period, origin: s.origin, pending: s.pending, at: Date.now() });
    try {
      const { url } = await api.checkout({
        period: s.period,
        pendingSongId: s.pending?.songId,
        pendingStems: s.pending?.stems,
      });
      window.location.assign(url);
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.code === "already_subscribed") {
        void queryClient.invalidateQueries({ queryKey: ["me"] });
        usePaywall.setState({ open: false });
        return;
      }
      setError((e as Error).message || "We couldn’t start checkout. Try again.");
    }
  }

  async function managePlan() {
    setBusy(true);
    try {
      const { url } = await api.portal();
      window.location.assign(url);
    } catch (e) {
      setBusy(false);
      setError((e as Error).message);
    }
  }

  const outcome = s.outcome;
  const price = priceLabel(s.period);
  const exhausted = s.reason === "allowance_exhausted" && plan?.tier === "pro";
  const onHold = plan?.tier === "pro" && plan.status === "past_due";
  const freeUsed = plan?.tier === "free" ? !plan.freeSongAvailable : false;
  // A Free account with the song unused only hits the paywall from Separate
  // when it asked for 7–12 stems (the free song covers 1–6).
  const eyebrow = freeUsed
    ? "You’ve used your free song"
    : plan?.tier === "free" && s.origin === "separate"
      ? "Your free song covers up to 6 stems"
      : "Timbrel Pro";

  let body: React.ReactNode;
  if (exhausted || onHold) {
    const when = shortDate(plan?.refillsAt ?? plan?.periodEndsAt ?? null);
    body = (
      <div className="bw-plan bw-notice">
        <header className="bw-head">
          <div className="bw-copy">
            <p className="bw-eyebrow">{onHold ? "Payment issue" : "Used this month"}</p>
            <DialogTitle className="bw-title">
              {onHold ? (
                <>
                  Keep hearing <em className="tb-display">every part.</em>
                </>
              ) : (
                <>
                  Back on <em className="tb-display">{when || "the 1st"}.</em>
                </>
              )}
            </DialogTitle>
            <DialogDescription className="bw-sub">
              {onHold
                ? "Your last payment didn’t go through. Update your payment details to keep splitting."
                : `Your songs refill on ${when || "the next refill date"}. Unused songs don’t roll over, and failed splits never count.`}
            </DialogDescription>
          </div>
          <CloseButton />
        </header>
        {s.pending && !onHold && (
          <p className="bw-allowance">
            {s.pending.title} stays in your library, ready to split after the refill.
          </p>
        )}
        <div className="bw-checkout">
          <button
            ref={cta}
            type="button"
            className="bw-cta"
            disabled={busy}
            onClick={() => (onHold ? void managePlan() : s.close())}
          >
            {busy ? <LoaderCircle size={16} className="lib-spin" /> : null}
            {onHold ? "Update payment" : "Got it"}
          </button>
          {error && (
            <p className="bw-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    );
  } else {
    const ctaLabel =
      outcome === "confirmed" ? (
        <span className="bw-cta-done">
          <SuccessCheck small />
          {periodName(s.period)} plan active
        </span>
      ) : outcome === "confirming" ? (
        <>
          <LoaderCircle size={16} className="lib-spin" aria-hidden="true" />
          Confirming payment…
        </>
      ) : outcome === "slow" ? (
        "Close"
      ) : busy ? (
        <>
          <LoaderCircle size={16} className="lib-spin" aria-hidden="true" />
          Opening checkout…
        </>
      ) : outcome === "failed" ? (
        <>Try again · {price}</>
      ) : outcome === "canceled" ? (
        <>Continue · {price}</>
      ) : (
        <span>
          Continue with{" "}
          <span key={s.period} className="bw-morph">
            {s.period} · {price}
          </span>
        </span>
      );
    body = (
      <div className="bw-plan">
        <header className="bw-head">
          <div className="bw-copy">
            <p className="bw-eyebrow">{eyebrow}</p>
            <DialogTitle className="bw-title">
              Keep hearing <em className="tb-display">every part.</em>
            </DialogTitle>
            <DialogDescription className="bw-sub">
              Subscribe to keep splitting. One plan, priced at about what the GPUs cost us.
            </DialogDescription>
          </div>
          <CloseButton />
        </header>
        <div className="bw-options">
          <PlanOptions
            period={s.period}
            onChange={s.setPeriod}
            disabled={busy || outcome === "confirming" || outcome === "confirmed"}
          />
          <p className="bw-allowance">
            Hundreds of songs every month with either billing period. Your allowance refills
            monthly; unused songs don’t roll over. Splits with 7–12 stems count as two songs.
          </p>
        </div>
        <div className="bw-includes">
          {INCLUDES.map((col, i) => (
            <ul key={i}>
              {col.map((item) => (
                <li key={item}>
                  <Check size={14} strokeWidth={2} aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          ))}
        </div>
        <div className="bw-checkout">
          {(outcome === "canceled" || outcome === "failed") && (
            <div
              className="bw-outcome"
              data-outcome={outcome}
              role={outcome === "failed" ? "alert" : "status"}
            >
              <p className="bw-outcome-title">
                {outcome === "failed" ? (
                  <AlertCircle size={15} aria-hidden="true" />
                ) : (
                  <CircleSlash size={15} aria-hidden="true" />
                )}
                {outcome === "failed" ? "Payment didn’t go through" : "Checkout canceled"}
              </p>
              <p className="bw-outcome-note">Nothing was charged.</p>
            </div>
          )}
          {outcome === "slow" && (
            <p className="bw-outcome-note" role="status">
              Your payment is still processing. Your plan shows up here as soon as it’s
              confirmed{s.pending ? `, and ${s.pending.title} joins the queue` : ""}.
            </p>
          )}
          {s.pending && (
            <PendingRow
              pending={s.pending}
              state={
                outcome === "confirmed"
                  ? "queued"
                  : outcome === "canceled" || outcome === "failed"
                    ? "kept"
                    : "waiting"
              }
            />
          )}
          <div className="bw-cta-group">
            <button
              ref={cta}
              type="button"
              className="bw-cta"
              data-state={outcome ?? (busy ? "busy" : "idle")}
              aria-disabled={busy || outcome === "confirming" || outcome === "confirmed" || undefined}
              onClick={() => {
                if (outcome === "slow") return s.close();
                if (busy || outcome === "confirming" || outcome === "confirmed") return;
                void checkout();
              }}
            >
              {ctaLabel}
            </button>
            <p className="bw-disclosure">
              {price} billed {s.period}. Renews until canceled; cancel anytime in Settings.
            </p>
            {MOCK && <p className="bw-mock">Local demo checkout · no payment is taken.</p>}
          </div>
          {error && (
            <p className="bw-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    );
  }

  const showSong = !!freeSong && !exhausted && !onHold;
  return (
    <Dialog
      open={s.open}
      onOpenChange={(open) => {
        if (!open && !busy && s.outcome !== "confirmed") s.close();
      }}
    >
      <DialogContent
        className="tb-dialog bw-dialog"
        data-song={showSong || undefined}
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          // Yearly is focused on open; outcomes focus the CTA.
          e.preventDefault();
          const el = e.currentTarget as HTMLElement;
          requestAnimationFrame(() => {
            if (usePaywall.getState().outcome) cta.current?.focus();
            else
              (el.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ?? cta.current)?.focus();
          });
        }}
        onCloseAutoFocus={(e) => {
          const target = focusTarget.current;
          focusTarget.current = null;
          if (!target) return;
          e.preventDefault();
          // The queued row renders after the songs refetch.
          let tries = 0;
          const focus = () => {
            const el = document.querySelector<HTMLElement>(target);
            if (el) el.focus();
            else if (tries++ < 20) window.setTimeout(focus, 100);
          };
          focus();
        }}
      >
        <SheetHandle onDismiss={() => !busy && s.close()} />
        {showSong && <SongPanel song={freeSong} active={s.open} />}
        {body}
      </DialogContent>
    </Dialog>
  );
}

function CloseButton() {
  const close = usePaywall((s) => s.close);
  return (
    <button type="button" className="bw-close" aria-label="Close" onClick={close}>
      <X size={15} />
    </button>
  );
}
