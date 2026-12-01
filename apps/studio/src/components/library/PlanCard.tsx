import { CircleAlert, Sparkles } from "lucide-react";
import type { PlanState } from "@core/web";
import { api } from "../../lib/api";
import {
  openPaywall,
  planName,
  shortDate,
  usePlan,
} from "../../lib/billing";

const LEVEL: Record<PlanState["usage"]["level"], string> = {
  plenty: "plenty left",
  low: "running low",
  out: "none left",
};

/** What sits at the right of the card head: the next date that matters. */
function headNote(plan: PlanState) {
  if (plan.tier === "free")
    return `${plan.freeSongAvailable ? 0 : 1} of 1 song used`;
  if (plan.status === "past_due") return "Payment issue";
  if (plan.status === "canceling")
    return plan.refillsAt
      ? `Refills ${shortDate(plan.refillsAt)}`
      : `Ends ${shortDate(plan.periodEndsAt)}`;
  return plan.refillsAt ? `Refills ${shortDate(plan.refillsAt)}` : "";
}

/** Small ring meter for the tablet rail and the phone top bar. */
function Ring({ fraction }: { fraction: number }) {
  const c = 2 * Math.PI * 8;
  return (
    <svg className="tb-plan-ring" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="8" />
      <circle
        cx="10"
        cy="10"
        r="8"
        style={{ strokeDasharray: c, strokeDashoffset: c * (1 - fraction) }}
      />
    </svg>
  );
}

async function manage() {
  try {
    const { url } = await api.portal();
    window.location.assign(url);
  } catch {
    openPaywall({ origin: "upgrade" });
  }
}

/**
 * Sidebar plan card (boards 02 and 06). Free: "Free · 1 of 1 song used" +
 * Upgrade. Pro: "Yearly plan · Refills Jan 1", the month's meter and "Used
 * this month · plenty left". Never shows allowance numbers. Focus lands here
 * after an Upgrade checkout is confirmed.
 */
export function PlanCard() {
  const { plan } = usePlan();
  if (!plan)
    return <div className="tb-plan" data-loading aria-hidden="true" />;
  const free = plan.tier === "free";
  const name = planName(plan);
  const label = free
    ? `Free plan, ${plan.freeSongAvailable ? "free song not used yet" : "free song used"}`
    : `${name}, ${LEVEL[plan.usage.level]} this month${plan.status === "past_due" ? ", payment issue" : ""}`;
  return (
    <div
      className="tb-plan"
      data-tier={plan.tier}
      data-status={plan.status ?? undefined}
      tabIndex={-1}
      role="group"
      aria-label={label}
    >
      <div className="tb-plan-full">
        <p className="tb-plan-head">
          <span key={name} className="tb-plan-name lib-swap">
            {name}
          </span>
          <span className="tb-plan-date">{headNote(plan)}</span>
        </p>
        <span
          className="tb-plan-meter"
          role="meter"
          aria-label={free ? "Free song" : "Used this month"}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(plan.usage.fraction * 100)}
          aria-valuetext={free ? (plan.freeSongAvailable ? "Not used" : "Used") : LEVEL[plan.usage.level]}
        >
          <i style={{ transform: `scaleX(${plan.usage.fraction})` }} />
        </span>
        {free ? (
          <button
            type="button"
            className="tb-plan-upgrade"
            onClick={() => openPaywall({ origin: "upgrade" })}
          >
            Upgrade
          </button>
        ) : plan.status === "past_due" ? (
          <button type="button" className="tb-plan-upgrade" onClick={() => void manage()}>
            Update payment
          </button>
        ) : (
          <p className="tb-plan-note">
            {plan.status === "canceling" && plan.refillsAt && plan.periodEndsAt
              ? `Ends ${shortDate(plan.periodEndsAt)}`
              : "Used this month"}{" "}
            · {LEVEL[plan.usage.level]}
          </p>
        )}
      </div>
      {/* Rail + phone: one 44 px control. */}
      {free || plan.status === "past_due" ? (
        <button
          type="button"
          className="tb-plan-compact"
          aria-label={free ? "Upgrade to Timbrel Pro" : "Update payment"}
          onClick={() => (free ? openPaywall({ origin: "upgrade" }) : void manage())}
        >
          {free ? (
            <Sparkles size={18} strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <CircleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
          )}
          <span className="tb-plan-compact-label">{free ? "Upgrade" : "Update payment"}</span>
        </button>
      ) : (
        <span className="tb-plan-compact" aria-hidden="true">
          <Ring fraction={plan.usage.fraction} />
          <span className="tb-plan-compact-label">
            {name} · {LEVEL[plan.usage.level]}
          </span>
        </span>
      )}
    </div>
  );
}
