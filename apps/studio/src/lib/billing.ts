/**
 * Plan state and the paywall (board 06). Shared with the picker (agent C):
 *
 *   usePlan()            → the signed-in user's PlanState plus derived flags
 *   usageCopy(plan)      → "Plenty left this month" style copy (no numbers)
 *   songsLabel(n)        → "1 song" / "2 songs" (allowance units)
 *   openPaywall(opts)    → opens the paywall (Upgrade, or a 402 from Separate)
 *   isPaywallError(e)    → true when a Separate failure already opened it
 *
 * Copy rule (founder): never show allowance numbers, never mention refunds.
 */
import { useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import {
  PLAN_PRICES,
  songsFor,
  type AllowanceError,
  type BillingPeriod,
  type PlanState,
} from "@core/web";
import type { StemKind } from "@core/stems";
import { meQuery } from "./queries";
import { track } from "./analytics";

// Storage keys (declared first: the store's initial state reads them).
const CHECKOUT_KEY = "timbrel-checkout";
const PREF_KEY = "timbrel-plan-pref";
const FRESH_KEY = "timbrel-plan-pref-new";

// ---------------------------------------------------------------- plan

export function usePlan() {
  const query = useQuery(meQuery);
  const plan = query.data?.plan ?? null;
  return {
    plan,
    isPending: query.isPending,
    isPro: plan?.tier === "pro",
    isFree: plan?.tier === "free",
    /** Whether a new separation would be accepted right now. */
    canSeparate:
      !!plan &&
      (plan.tier === "free"
        ? plan.freeSongAvailable
        : plan.status !== "past_due" && plan.usage.level !== "out"),
    level: plan?.usage.level ?? null,
  };
}

/** Allowance units a split uses, written out: "1 song" / "2 songs". */
export function songsLabel(stemCount: number) {
  const n = songsFor(Math.min(12, Math.max(1, stemCount)));
  return `${n} ${n === 1 ? "song" : "songs"}`;
}

/** One vague line about what's left. Never a number. */
export function usageCopy(plan: PlanState | null): string {
  if (!plan) return "";
  if (plan.tier === "free")
    return plan.freeSongAvailable ? "Your free song is ready" : "Free song used";
  if (plan.usage.level === "out") return "None left this month";
  if (plan.usage.level === "low") return "Running low this month";
  return "Plenty left this month";
}

export const periodName = (p: BillingPeriod) =>
  p === "yearly" ? "Yearly" : "Monthly";
/** "Yearly plan" / "Monthly plan"; migrated credit users have no period. */
export const planName = (plan: PlanState) =>
  plan.tier === "free"
    ? "Free"
    : plan.period
      ? `${periodName(plan.period)} plan`
      : "Pro plan";

/** "Jan 1" in the viewer's locale. */
export function shortDate(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export const priceLabel = (p: BillingPeriod) =>
  `$${(PLAN_PRICES[p].cents / 100).toFixed(2)}`;
/** "Save 58%": yearly against twelve monthly payments. */
export const yearlySaving = () =>
  Math.round(
    (1 - PLAN_PRICES.yearly.cents / (PLAN_PRICES.monthly.cents * 12)) * 100,
  );
export const yearlyPerMonth = () =>
  `$${(Math.round(PLAN_PRICES.yearly.cents / 12) / 100).toFixed(2)}`;

// ---------------------------------------------------------------- paywall

/** A separation waiting for the plan: it resumes after checkout. */
export interface PendingSplit {
  songId: string;
  title: string;
  stems: StemKind[];
}
export type PaywallOrigin = "separate" | "upgrade" | "param";
/** Provider answer after the checkout redirect (motion spec 05 · Billing). */
export type CheckoutOutcome =
  | "canceled"
  | "failed"
  | "confirming"
  | "confirmed"
  | "slow";

interface PaywallState {
  open: boolean;
  /** "allowance_exhausted" shows the refill notice instead of plans. */
  reason: AllowanceError | null;
  origin: PaywallOrigin;
  period: BillingPeriod;
  pending: PendingSplit | null;
  outcome: CheckoutOutcome | null;
  setPeriod: (period: BillingPeriod) => void;
  close: () => void;
}

export const usePaywall = create<PaywallState>((set) => ({
  open: false,
  reason: null,
  origin: "upgrade",
  period: readPlanPreference() ?? "yearly",
  pending: null,
  outcome: null,
  setPeriod: (period) => {
    track("plan_selected", { period });
    set({ period });
  },
  // Selection is kept on close (spec: "Esc closes, selection kept").
  close: () => set({ open: false }),
}));

export function openPaywall(
  opts: {
    origin?: PaywallOrigin;
    reason?: AllowanceError;
    pending?: PendingSplit | null;
    period?: BillingPeriod;
    outcome?: CheckoutOutcome | null;
  } = {},
) {
  track("paywall_shown", {
    origin: opts.origin ?? "upgrade",
    reason: opts.reason ?? null,
    outcome: opts.outcome ?? null,
  });
  usePaywall.setState((s) => ({
    open: true,
    origin: opts.origin ?? "upgrade",
    reason: opts.reason ?? null,
    pending: opts.pending !== undefined ? opts.pending : null,
    period: opts.period ?? s.period,
    outcome: opts.outcome ?? null,
  }));
}

/**
 * Thrown back to the picker after a 402 opened the paywall over it. The picker
 * should stay open and quiet (the paywall explains); its message is a fallback.
 */
export class PaywallError extends Error {
  constructor(readonly reason: AllowanceError) {
    super(
      reason === "allowance_exhausted"
        ? "You’ve used this month’s songs."
        : "You’ve used your free song. Subscribe to keep splitting.",
    );
  }
}
export const isPaywallError = (e: unknown): e is PaywallError =>
  e instanceof PaywallError;

// ---------------------------------------------------------------- checkout context
// Survives the provider redirect so the return route can resume the split.

export interface CheckoutContext {
  period: BillingPeriod;
  origin: PaywallOrigin;
  pending: PendingSplit | null;
  at: number;
}
function store(kind: "session" | "local") {
  try {
    return kind === "session" ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}
export function saveCheckoutContext(ctx: CheckoutContext) {
  try {
    store("session")?.setItem(CHECKOUT_KEY, JSON.stringify(ctx));
  } catch {
    /* private mode: the split simply won't auto-resume */
  }
}
export function readCheckoutContext(): CheckoutContext | null {
  try {
    const ctx = JSON.parse(store("session")?.getItem(CHECKOUT_KEY) || "null");
    // Ignore stale contexts (an abandoned checkout from another day).
    return ctx && Date.now() - ctx.at < 6 * 3600_000 ? ctx : null;
  } catch {
    return null;
  }
}
export function clearCheckoutContext() {
  try {
    store("session")?.setItem(CHECKOUT_KEY, "null");
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- ?plan= from the landing page
// Stored through sign-in (localStorage: a magic link may open a new tab).

function readPlanPreference(): BillingPeriod | null {
  try {
    const v = store("local")?.getItem(PREF_KEY);
    return v === "yearly" || v === "monthly" ? v : null;
  } catch {
    return null;
  }
}
export const planPreference = readPlanPreference;
export function clearPlanPreference() {
  try {
    store("local")?.setItem(PREF_KEY, "");
    store("local")?.setItem(FRESH_KEY, "");
  } catch {
    /* ignore */
  }
}
/** Reads `?plan=yearly|monthly` once at startup and drops it from the URL. */
export function capturePlanParam() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  const value = url.searchParams.get("plan");
  if (value !== "yearly" && value !== "monthly") return;
  try {
    store("local")?.setItem(PREF_KEY, value);
    // A fresh intent: open the paywall once it is relevant.
    store("local")?.setItem(FRESH_KEY, "1");
  } catch {
    /* ignore */
  }
  usePaywall.setState({ period: value });
  url.searchParams.delete("plan");
  window.history.replaceState(window.history.state, "", url.toString());
}
/** True while a landing-page `?plan=` intent hasn't been shown yet. */
export function hasFreshPlanIntent(): boolean {
  try {
    return store("local")?.getItem(FRESH_KEY) === "1";
  } catch {
    return false;
  }
}
export function consumeFreshPlanIntent() {
  try {
    store("local")?.setItem(FRESH_KEY, "");
  } catch {
    /* ignore */
  }
}
capturePlanParam();
