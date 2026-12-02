import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { openPaywall, readCheckoutContext } from "../lib/billing";
import { track } from "../lib/analytics";

/**
 * Provider redirect target (`/billing/return?status=…`). The outcome is shown
 * in the paywall over the Library: canceled and failed keep the selection;
 * anything else polls `/me` until the plan is Pro, then resumes the split.
 */
export const Route = createFileRoute("/_authenticated/billing/return")({
  validateSearch: (search: Record<string, unknown>) => ({
    status: typeof search.status === "string" ? search.status : undefined,
  }),
  component: BillingReturn,
});

function BillingReturn() {
  const { status } = Route.useSearch();
  const navigate = useNavigate();
  useEffect(() => {
    const ctx = readCheckoutContext();
    const s = (status || "").toLowerCase();
    track("checkout_returned", { status: s || "unknown", period: ctx?.period ?? null });
    if (s !== "portal") {
      openPaywall({
        origin: ctx?.origin ?? "upgrade",
        pending: ctx?.pending ?? null,
        period: ctx?.period,
        outcome: /cancel/.test(s)
          ? "canceled"
          : /fail|declin|error/.test(s)
            ? "failed"
            : "confirming",
      });
    }
    void navigate({ to: "/", replace: true });
  }, [status, navigate]);
  return null;
}
