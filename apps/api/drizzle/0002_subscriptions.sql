CREATE TABLE "plan_grants" (
	"user_id" text PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"customer_id" text NOT NULL,
	"product_id" text NOT NULL,
	"period" text NOT NULL,
	"status" text NOT NULL,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"current_period_end" timestamp with time zone NOT NULL,
	"event_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_period_valid" CHECK ("subscriptions"."period" IN ('yearly','monthly'))
);
--> statement-breakpoint
ALTER TABLE "separations" ADD COLUMN "plan" text DEFAULT 'credits' NOT NULL;--> statement-breakpoint
ALTER TABLE "separations" ADD COLUMN "stem_energy" jsonb;--> statement-breakpoint
ALTER TABLE "separations" ADD COLUMN "error_code" text;--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "artwork_key" text;--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "artwork_pending" jsonb;--> statement-breakpoint
ALTER TABLE "plan_grants" ADD CONSTRAINT "plan_grants_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subscriptions_user_idx" ON "subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "separations_created_idx" ON "separations" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "separations" ADD CONSTRAINT "separation_plan_valid" CHECK ("separations"."plan" IN ('credits','free','pro'));--> statement-breakpoint
-- Credit packs → subscription. Anyone holding unused credits gets Pro without
-- billing: one month per 12 credits (about what those credits cost against
-- the $4.99 monthly plan), rounded up, between 1 and 12 months, starting now.
-- Balances and the ledger are kept unchanged for the record; nothing reads
-- them any more except refunds of jobs that were already paid with credits.
INSERT INTO "plan_grants" ("user_id", "started_at", "ends_at", "reason")
SELECT "user_id", now(), now() + make_interval(months => LEAST(12, GREATEST(1, CEIL("balance" / 12.0)::int))), 'credit_migration'
FROM "credit_balances" WHERE "balance" > 0
ON CONFLICT ("user_id") DO NOTHING;
