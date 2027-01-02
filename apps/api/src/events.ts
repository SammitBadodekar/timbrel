/**
 * Business events leaving the API: a Slack ping for every signup, checkout and
 * paid subscription, plus server-side PostHog events so funnels stay accurate when
 * a browser blocks analytics. Each sink is optional (unset env → no-op), and
 * nothing here may slow down or fail the request that triggered it.
 */
import { PLAN_PRICES, type BillingPeriod } from "@timbrel/core";

export interface CheckoutInfo {
  userId: string;
  email: string;
  period: BillingPeriod;
  /** The user picked stems for a song first; it separates after payment. */
  pendingSong: boolean;
  returning: boolean;
}
export interface SubscriptionInfo {
  type: string;
  status: string;
  userId: string | null;
  email: string;
  period: BillingPeriod;
  subscriptionId: string;
}
export interface SignupInfo {
  userId: string;
  email: string;
  /** How the account was created: "Google", "Email code", "Magic link". */
  method: string;
  /** Referral tag from the link that brought them ("producthunt"), if any. */
  source: string | null;
}
export interface Events {
  checkoutCreated(info: CheckoutInfo): void;
  subscriptionChanged(info: SubscriptionInfo): void;
  userSignedUp(info: SignupInfo): void;
}
export const noEvents: Events = {
  checkoutCreated() {},
  subscriptionChanged() {},
  userSignedUp() {},
};

const TIMEOUT_MS = 5000;
async function post(url: string, body: unknown, label: string) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.warn(`[events] ${label} answered ${res.status}`);
  } catch (error) {
    console.warn(`[events] ${label} failed:`, (error as Error).message);
  }
}

const price = (period: BillingPeriod) => PLAN_PRICES[period].label;
const usd = (period: BillingPeriod) => PLAN_PRICES[period].cents / 100;

/** Subscription events worth a Slack ping (the rest only reach PostHog). */
const SLACK_SUBSCRIPTION: Record<string, string> = {
  "subscription.active": ":tada: New Timbrel Pro subscriber",
  "subscription.renewed": ":repeat: Timbrel Pro renewed",
  "subscription.cancelled": ":wave: Timbrel Pro cancelled",
  "subscription.failed": ":warning: Timbrel Pro payment failed",
  "subscription.on_hold": ":warning: Timbrel Pro on hold (payment failing)",
};

export function createEvents(config: {
  slackWebhookUrl?: string;
  posthogKey?: string;
  posthogHost?: string;
  /** "live_mode" vs "test_mode": test checkouts are labelled in Slack. */
  environment?: string;
}): Events {
  const { slackWebhookUrl, posthogKey } = config;
  const host = (config.posthogHost || "https://us.i.posthog.com").replace(
    /\/$/,
    "",
  );
  const test =
    config.environment && config.environment !== "live_mode" ? " [TEST]" : "";
  // `billing` labels Dodo test-mode payments; signups are always real accounts.
  const slack = (text: string, fields: [string, string][], billing = true) => {
    if (!slackWebhookUrl) return;
    const label = billing ? test : "";
    void post(
      slackWebhookUrl,
      {
        text: `${text}${label}`,
        blocks: [
          {
            type: "section",
            text: { type: "mrkdwn", text: `*${text}${label}*` },
          },
          {
            type: "section",
            fields: fields.map(([k, v]) => ({
              type: "mrkdwn",
              text: `*${k}*\n${v}`,
            })),
          },
        ],
      },
      "slack",
    );
  };
  const capture = (
    distinctId: string,
    event: string,
    properties: Record<string, unknown>,
  ) => {
    if (!posthogKey) return;
    void post(
      `${host}/i/v0/e/`,
      {
        api_key: posthogKey,
        event,
        distinct_id: distinctId,
        properties: { ...properties, source: "api", $lib: "timbrel-api" },
        timestamp: new Date().toISOString(),
      },
      "posthog",
    );
  };
  return {
    userSignedUp(info) {
      slack(
        ":wave: New Timbrel signup",
        [
          ["Email", info.email],
          ["Via", info.method],
          ["From", info.source ?? "Direct or unknown"],
        ],
        false,
      );
      // The person property lets any later event (split, checkout, paid) be
      // broken down by where the account came from.
      capture(info.userId, "signed_up", {
        method: info.method,
        ref: info.source,
        $set_once: { signup_source: info.source ?? "direct" },
      });
    },
    checkoutCreated(info) {
      slack(":shopping_trolley: Timbrel checkout started", [
        ["Email", info.email],
        ["Plan", `Pro ${info.period} · ${price(info.period)}`],
        ["Customer", info.returning ? "Returning" : "New"],
        ["From", info.pendingSong ? "Paywall on a song" : "Upgrade button"],
      ]);
      capture(info.userId, "checkout_created", {
        period: info.period,
        price_usd: usd(info.period),
        pending_song: info.pendingSong,
        returning_customer: info.returning,
      });
    },
    subscriptionChanged(info) {
      const title = SLACK_SUBSCRIPTION[info.type];
      if (title)
        slack(title, [
          ["Email", info.email],
          ["Plan", `Pro ${info.period} · ${price(info.period)}`],
          ["Status", info.status],
          ["Subscription", info.subscriptionId],
        ]);
      if (info.userId)
        capture(info.userId, info.type.replace(".", "_"), {
          period: info.period,
          status: info.status,
          price_usd: usd(info.period),
        });
    },
  };
}
