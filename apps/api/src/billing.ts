/**
 * Subscription billing: one plan (Timbrel Pro) billed monthly or yearly, a
 * monthly song allowance anchored to the subscription start, and one free
 * song for accounts that have never split anything.
 *
 * Usage is never stored as a counter. It is the sum of allowance units of the
 * user's separations that did not fail, so a failed job gives its usage back by
 * itself and webhooks/callbacks can be replayed safely.
 */
import { and, desc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import type { BillingPeriod, PlanState, UsageLevel } from "@timbrel/core";
import type { Database, Transaction } from "./db";
import {
  planGrants,
  purchases,
  separations,
  songs,
  subscriptions,
  user,
} from "./db/schema";
import type { SeparationPlan } from "./types";

type Db = Database | Transaction;
type SubscriptionRow = typeof subscriptions.$inferSelect;

export const DEFAULT_MONTHLY_ALLOWANCE = 150;
/** Share of the allowance used at which the UI says "low". */
const LOW_AT = 0.8;
/** Months of Pro granted per legacy credit (rounded up, 1..12): see drizzle/0002. */
export const CREDITS_PER_GRANT_MONTH = 12;
/** Legacy credit packs, only for late `payment.succeeded` webhooks. */
export const LEGACY_PACK_CREDITS: Record<string, number> = {
  practice: 30,
  studio: 120,
};

/** `anchor` plus `months` calendar months in UTC, clamping to the month's last day. */
export function addMonths(anchor: Date, months: number): Date {
  const year = anchor.getUTCFullYear(),
    month = anchor.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(anchor.getUTCDate(), lastDay),
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
}

/** The allowance month containing `now`, counted in whole months from `anchor`. */
export function allowanceWindow(anchor: Date, now: Date) {
  if (now < anchor) return { start: anchor, end: addMonths(anchor, 1) };
  let months =
    (now.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
    now.getUTCMonth() -
    anchor.getUTCMonth();
  if (addMonths(anchor, months) > now) months--;
  return {
    start: addMonths(anchor, months),
    end: addMonths(anchor, months + 1),
  };
}

export interface Entitlement {
  source: "subscription" | "grant";
  period: BillingPeriod | null;
  status: "active" | "canceling" | "past_due";
  /** Can start separations (false while a renewal payment is on hold). */
  usable: boolean;
  anchor: Date;
  /** Renewal date, or when a canceling plan / grant ends. */
  periodEnd: Date;
  /** Will not renew: the plan ends at periodEnd. */
  ending: boolean;
}

/** Maps a Dodo subscription snapshot to an entitlement, or null when it gives none. */
export function subscriptionEntitlement(
  row: SubscriptionRow,
  now: Date,
): Entitlement | null {
  const base = {
    source: "subscription" as const,
    period: row.period,
    anchor: row.startedAt,
    periodEnd: row.currentPeriodEnd,
  };
  switch (row.status) {
    case "active":
      return {
        ...base,
        status: row.cancelAtPeriodEnd ? "canceling" : "active",
        usable: true,
        ending: row.cancelAtPeriodEnd,
      };
    // Dodo's grace window after a failed renewal: keep working.
    case "past_due":
      return { ...base, status: "past_due", usable: true, ending: false };
    // Renewal failed and the grace window is over: show the problem, block use.
    case "on_hold":
      return { ...base, status: "past_due", usable: false, ending: false };
    // Cancelled: paid time runs to the end of the period.
    case "cancelled":
      return row.currentPeriodEnd > now
        ? { ...base, status: "canceling", usable: true, ending: true }
        : null;
    default: // pending, failed, expired, paused
      return null;
  }
}

const rank = (e: Entitlement) => (e.usable ? 0 : 1);

export class Billing {
  constructor(
    private readonly db: Database,
    private readonly clock: () => number,
    readonly monthlyAllowance = DEFAULT_MONTHLY_ALLOWANCE,
    /** Dodo products that are Timbrel Pro. */
    private readonly proProductIds: readonly string[] = [],
  ) {}

  private get now() {
    return new Date(this.clock());
  }

  /** The user's best current entitlement: a usable subscription, then a grant. */
  async entitlement(userId: string, db: Db = this.db) {
    const now = this.now;
    const rows = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .orderBy(desc(subscriptions.startedAt));
    const fromSubs = rows
      .map((row) => subscriptionEntitlement(row, now))
      .filter((e): e is Entitlement => !!e)
      .sort((a, b) => rank(a) - rank(b));
    if (fromSubs[0]?.usable) return fromSubs[0];
    const [grant] = await db
      .select()
      .from(planGrants)
      .where(eq(planGrants.userId, userId));
    if (grant && grant.endsAt > now)
      return {
        source: "grant",
        period: null,
        status: "canceling",
        usable: true,
        anchor: grant.startedAt,
        periodEnd: grant.endsAt,
        ending: true,
      } satisfies Entitlement;
    return fromSubs[0] ?? null;
  }

  /** Allowance units used by non-failed Pro jobs since `since`. */
  async proUsage(userId: string, since: Date, db: Db = this.db) {
    const [row] = await db
      .select({
        used: sql<number>`coalesce(sum(${separations.credits}), 0)::int`,
      })
      .from(separations)
      .innerJoin(songs, eq(songs.id, separations.songId))
      .where(
        and(
          eq(songs.userId, userId),
          eq(separations.plan, "pro"),
          ne(separations.status, "error"),
          gte(separations.createdAt, since),
        ),
      );
    return row?.used ?? 0;
  }

  /** The free song is available until the account has any split that didn't fail. */
  async freeSongAvailable(userId: string, db: Db = this.db) {
    const [row] = await db
      .select({ id: separations.id })
      .from(separations)
      .innerJoin(songs, eq(songs.id, separations.songId))
      .where(and(eq(songs.userId, userId), ne(separations.status, "error")))
      .limit(1);
    return !row;
  }

  private level(fraction: number): UsageLevel {
    return fraction >= 1 ? "out" : fraction >= LOW_AT ? "low" : "plenty";
  }

  async plan(userId: string): Promise<PlanState> {
    const now = this.now;
    const ent = await this.entitlement(userId);
    if (ent) {
      const window = allowanceWindow(ent.anchor, now);
      const used = await this.proUsage(userId, window.start);
      const fraction = Math.min(1, used / this.monthlyAllowance);
      return {
        tier: "pro",
        period: ent.period,
        status: ent.status,
        refillsAt:
          ent.ending && ent.periodEnd <= window.end
            ? null
            : window.end.toISOString(),
        periodEndsAt: ent.periodEnd.toISOString(),
        usage: {
          fraction,
          level: ent.usable ? this.level(fraction) : "out",
        },
        freeSongAvailable: false,
      };
    }
    const free = await this.freeSongAvailable(userId);
    return {
      tier: "free",
      period: null,
      status: null,
      refillsAt: null,
      periodEndsAt: null,
      usage: { fraction: free ? 0 : 1, level: free ? "plenty" : "out" },
      freeSongAvailable: free,
    };
  }

  /**
   * Decides what pays for a new separation of `units` songs, or the 402 code.
   * Call inside the start transaction; it serialises the user's starts with an
   * advisory lock so concurrent requests can't both take the last song.
   */
  async authorize(
    tx: Transaction,
    userId: string,
    units: number,
  ): Promise<
    | { plan: SeparationPlan }
    | { error: "plan_required" | "allowance_exhausted" }
  > {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`billing:${userId}`}))`,
    );
    const ent = await this.entitlement(userId, tx);
    if (ent?.usable) {
      const window = allowanceWindow(ent.anchor, this.now);
      const used = await this.proUsage(userId, window.start, tx);
      return used + units <= this.monthlyAllowance
        ? { plan: "pro" }
        : { error: "allowance_exhausted" };
    }
    if (!ent && units <= 1 && (await this.freeSongAvailable(userId, tx)))
      return { plan: "free" };
    return { error: "plan_required" };
  }

  /** Dodo customer id to open the portal with (the most recent subscription's). */
  async customerId(userId: string) {
    const [row] = await this.db
      .select({ customerId: subscriptions.customerId })
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .orderBy(desc(subscriptions.startedAt))
      .limit(1);
    return row?.customerId ?? null;
  }

  /** A subscription that still bills or runs (checkout would double-charge). */
  async hasLiveSubscription(userId: string) {
    const now = this.now;
    const rows = await this.db
      .select()
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.userId, userId),
          inArray(subscriptions.status, [
            "active",
            "past_due",
            "on_hold",
            "cancelled",
          ]),
        ),
      );
    return rows.some((row) => subscriptionEntitlement(row, now));
  }

  /**
   * Applies a `subscription.*` webhook. Each event carries the whole
   * subscription, so the newest snapshot (by event timestamp) wins and
   * redeliveries or out-of-order events are no-ops.
   */
  async applySubscriptionEvent(event: SubscriptionEvent) {
    const data = event.data;
    const eventAt = new Date(event.timestamp);
    if (Number.isNaN(eventAt.getTime()))
      return { ok: true as const, ignored: "bad_timestamp" };
    if (!(await this.isOurs(data)))
      return { ok: true as const, ignored: "other_product" };
    const userId = await this.resolveUser(data);
    if (!userId) {
      console.warn(
        "[billing] subscription for unknown user",
        data.subscription_id,
      );
      return { ok: true as const, ignored: "unknown_user" };
    }
    const values = {
      id: data.subscription_id,
      userId,
      customerId: data.customer.customer_id,
      productId: data.product_id,
      period: periodOf(data),
      status: data.status,
      cancelAtPeriodEnd: data.cancel_at_next_billing_date,
      startedAt: new Date(data.created_at),
      currentPeriodEnd: new Date(data.next_billing_date),
      eventAt,
      updatedAt: this.now,
    };
    await this.db
      .insert(subscriptions)
      .values(values)
      .onConflictDoUpdate({
        target: subscriptions.id,
        set: {
          customerId: values.customerId,
          productId: values.productId,
          period: values.period,
          status: values.status,
          cancelAtPeriodEnd: values.cancelAtPeriodEnd,
          startedAt: values.startedAt,
          currentPeriodEnd: values.currentPeriodEnd,
          eventAt: values.eventAt,
          updatedAt: values.updatedAt,
        },
        setWhere: sql`${subscriptions.eventAt} <= ${eventAt.toISOString()}::timestamptz`,
      });
    return { ok: true as const };
  }

  /**
   * The Dodo business is shared with other apps and its webhooks carry all of
   * their subscriptions. A subscription already stored stays ours even if its
   * product has since been replaced by a new one.
   */
  private async isOurs(data: SubscriptionEvent["data"]) {
    if (this.proProductIds.includes(data.product_id)) return true;
    const [known] = await this.db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(eq(subscriptions.id, data.subscription_id));
    return !!known;
  }

  private async resolveUser(data: SubscriptionEvent["data"]) {
    const fromMetadata = data.metadata?.userId;
    if (typeof fromMetadata === "string" && fromMetadata) {
      const [row] = await this.db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, fromMetadata));
      if (row) return row.id;
    }
    const [known] = await this.db
      .select({ userId: subscriptions.userId })
      .from(subscriptions)
      .where(eq(subscriptions.id, data.subscription_id));
    if (known) return known.userId;
    const [byEmail] = await this.db
      .select({ id: user.id })
      .from(user)
      .where(sql`lower(${user.email}) = lower(${data.customer.email})`);
    return byEmail?.id ?? null;
  }

  /**
   * A one-off credit-pack payment that lands after the switch (checkout opened
   * before the deploy) becomes Pro time, exactly once per payment.
   */
  async applyLegacyPackPayment(data: LegacyPayment) {
    const credits = LEGACY_PACK_CREDITS[data.metadata.packId];
    if (!credits) return { ok: true as const, ignored: "unknown_pack" };
    const now = this.now;
    await this.db.transaction(async (tx) => {
      const [exists] = await tx
        .select({ id: user.id })
        .from(user)
        .where(eq(user.id, data.metadata.userId));
      if (!exists) return;
      const inserted = await tx
        .insert(purchases)
        .values({
          dodoPaymentId: data.payment_id,
          userId: data.metadata.userId,
          pack: data.metadata.packId,
          credits,
          amount: data.total_amount,
          status: "succeeded",
        })
        .onConflictDoNothing()
        .returning();
      if (!inserted.length) return;
      const months = grantMonths(credits);
      const [grant] = await tx
        .select()
        .from(planGrants)
        .where(eq(planGrants.userId, data.metadata.userId))
        .for("update");
      if (grant && grant.endsAt > now)
        await tx
          .update(planGrants)
          .set({ endsAt: addMonths(grant.endsAt, months) })
          .where(eq(planGrants.userId, data.metadata.userId));
      else
        await tx
          .insert(planGrants)
          .values({
            userId: data.metadata.userId,
            startedAt: now,
            endsAt: addMonths(now, months),
            reason: "legacy_pack_payment",
          })
          .onConflictDoUpdate({
            target: planGrants.userId,
            set: {
              startedAt: now,
              endsAt: addMonths(now, months),
              reason: "legacy_pack_payment",
            },
          });
    });
    return { ok: true as const };
  }
}

/** Legacy credits → months of Pro: one month per 12 credits, rounded up, 1..12. */
export const grantMonths = (credits: number) =>
  Math.min(12, Math.max(1, Math.ceil(credits / CREDITS_PER_GRANT_MONTH)));

export function periodOf(data: SubscriptionEvent["data"]): BillingPeriod {
  const interval =
    data.payment_frequency_interval ?? data.subscription_period_interval;
  return interval === "Year" ? "yearly" : "monthly";
}

export interface SubscriptionEvent {
  type: string;
  timestamp: string;
  data: {
    subscription_id: string;
    status: string;
    product_id: string;
    customer: { customer_id: string; email: string };
    metadata?: Record<string, unknown>;
    created_at: string;
    next_billing_date: string;
    cancel_at_next_billing_date: boolean;
    payment_frequency_interval?: string;
    subscription_period_interval?: string;
  };
}

export interface LegacyPayment {
  payment_id: string;
  total_amount: number;
  metadata: { userId: string; packId: string };
}
