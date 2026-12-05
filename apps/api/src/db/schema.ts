import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  doublePrecision,
  bigint,
  jsonb,
  check,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import type {
  BillingPeriod,
  Lyrics,
  StemKind,
  SeparationResult,
  SongAnalysis,
  SeparationStatus,
  WebSeparationStage,
} from "@timbrel/core";
import type {
  ProjectState,
  SeparationErrorCode,
  SeparationPlan,
  SongSourceProvider,
  SongStatus,
} from "../types";
const time = (name: string) => timestamp(name, { withTimezone: true });
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});
export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: time("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);
export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: time("access_token_expires_at"),
    refreshTokenExpiresAt: time("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);
export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: time("expires_at").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);
export const creditBalances = pgTable(
  "credit_balances",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    balance: integer("balance").notNull().default(0),
  },
  (t) => [check("balance_nonnegative", sql`${t.balance} >= 0`)],
);
export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    delta: integer("delta").notNull(),
    reason: text("reason", {
      enum: ["purchase", "separation", "refund", "grant"],
    }).notNull(),
    ref: text("ref").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ledger_reason_ref_unique").on(t.reason, t.ref),
    index("ledger_user_idx").on(t.userId),
    check(
      "ledger_reason_valid",
      sql`${t.reason} IN ('purchase','separation','refund','grant')`,
    ),
  ],
);
export const purchases = pgTable("purchases", {
  dodoPaymentId: text("dodo_payment_id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id),
  pack: text("pack").notNull(),
  credits: integer("credits").notNull(),
  amount: integer("amount").notNull(),
  status: text("status").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
});
export const songs = pgTable(
  "songs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    title: text("title").notNull(),
    artist: text("artist"),
    durationSec: doublePrecision("duration_sec"),
    inputKey: text("input_key").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    mime: text("mime").notNull(),
    status: text("status")
      .$type<SongStatus>()
      .notNull()
      .default("awaiting_upload"),
    bpm: doublePrecision("bpm"),
    key: text("key"),
    lyrics: jsonb("lyrics").$type<Lyrics>(),
    lyricsFetchedAt: time("lyrics_fetched_at"),
    /** Link imports: where the song came from ("spotify") and its canonical URL. */
    sourceProvider: text("source_provider").$type<SongSourceProvider>(),
    sourceUrl: text("source_url"),
    coverUrl: text("cover_url"),
    /** User-facing reason for status 'import_failed'. */
    importError: text("import_error"),
    /** R2 key of verified cover art (uploaded or saved from a Spotify import). */
    artworkKey: text("artwork_key"),
    /** Declared artwork upload, checked against R2 when the song is confirmed. */
    artworkPending: jsonb("artwork_pending").$type<{
      contentType: string;
      bytes: number;
    }>(),
    createdAt: time("created_at").notNull().defaultNow(),
    deletedAt: time("deleted_at"),
  },
  (t) => [
    index("songs_user_idx").on(t.userId),
    check(
      "song_status_valid",
      sql`${t.status} IN ('awaiting_upload','uploaded','processing','ready','failed','importing','import_failed')`,
    ),
  ],
);
export const separations = pgTable(
  "separations",
  {
    id: text("id").primaryKey(),
    songId: text("song_id")
      .notNull()
      .references(() => songs.id),
    stems: jsonb("stems").$type<StemKind[]>().notNull(),
    /** Allowance units (songs) this job uses: 1–6 stems = 1, 7–12 = 2. */
    credits: integer("credits").notNull(),
    /**
     * What paid for it. "credits" = legacy credit packs (refunded to the
     * balance on failure); "free"/"pro" are counted from non-failed jobs, so a
     * failed job stops counting by itself.
     */
    plan: text("plan").$type<SeparationPlan>().notNull().default("credits"),
    /** Each stem's share of RMS energy from peaks.json (sums to ~1). */
    stemEnergy: jsonb("stem_energy").$type<Partial<Record<StemKind, number>>>(),
    status: text("status")
      .$type<SeparationStatus>()
      .notNull()
      .default("queued"),
    stage: text("stage")
      .$type<WebSeparationStage>()
      .notNull()
      .default("queued"),
    progress: doublePrecision("progress").notNull().default(0),
    message: text("message"),
    /** Why a job ended in "error" when it wasn't a failure: "canceled" by the user. */
    errorCode: text("error_code").$type<SeparationErrorCode>(),
    modalCallId: text("modal_call_id"),
    result: jsonb("result").$type<SeparationResult>(),
    analysis: jsonb("analysis").$type<SongAnalysis>(),
    /**
     * Set when a `done` callback said the full analysis (key, chords,
     * sections) is still coming; cleared by the `analysis` callback or after
     * ANALYSIS_TIMEOUT_MS by the sweeper. Null = nothing pending.
     */
    analysisPendingSince: time("analysis_pending_since"),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("separations_song_idx").on(t.songId),
    uniqueIndex("one_active_separation_per_song")
      .on(t.songId)
      .where(sql`${t.status} IN ('queued','running')`),
    check(
      "separation_status_valid",
      sql`${t.status} IN ('queued','running','done','error')`,
    ),
    check("progress_range", sql`${t.progress} >= 0 AND ${t.progress} <= 1`),
    check("separation_plan_valid", sql`${t.plan} IN ('credits','free','pro')`),
    index("separations_created_idx").on(t.createdAt),
  ],
);
export const projects = pgTable("projects", {
  songId: text("song_id")
    .primaryKey()
    .references(() => songs.id),
  state: jsonb("state").$type<ProjectState>().notNull(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

/**
 * Dodo subscriptions, one row per Dodo subscription, holding the latest
 * snapshot a webhook delivered. Webhooks carry the full subscription, so
 * applying the newest snapshot (by event timestamp) is idempotent.
 */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    customerId: text("customer_id").notNull(),
    productId: text("product_id").notNull(),
    period: text("period").$type<BillingPeriod>().notNull(),
    /** Dodo status: pending, active, on_hold, paused, cancelled, failed, expired, past_due. */
    status: text("status").notNull(),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    /** Subscription start; allowance months are anchored here. */
    startedAt: time("started_at").notNull(),
    currentPeriodEnd: time("current_period_end").notNull(),
    /** Timestamp of the webhook event that wrote this snapshot. */
    eventAt: time("event_at").notNull(),
    createdAt: time("created_at").notNull().defaultNow(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("subscriptions_user_idx").on(t.userId),
    check(
      "subscription_period_valid",
      sql`${t.period} IN ('yearly','monthly')`,
    ),
  ],
);
/**
 * Pro without billing, until `endsAt`. Used to migrate credit-pack balances
 * (see drizzle/0002) and for late legacy pack payments.
 */
export const planGrants = pgTable("plan_grants", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  startedAt: time("started_at").notNull(),
  endsAt: time("ends_at").notNull(),
  reason: text("reason").notNull(),
  createdAt: time("created_at").notNull().defaultNow(),
});
