ALTER TABLE "songs" DROP CONSTRAINT "song_status_valid";--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "source_provider" text;--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "source_url" text;--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "cover_url" text;--> statement-breakpoint
ALTER TABLE "songs" ADD COLUMN "import_error" text;--> statement-breakpoint
ALTER TABLE "songs" ADD CONSTRAINT "song_status_valid" CHECK ("songs"."status" IN ('awaiting_upload','uploaded','processing','ready','failed','importing','import_failed'));