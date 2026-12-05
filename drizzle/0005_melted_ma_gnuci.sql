ALTER TABLE "generations" ADD COLUMN "location" text;--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "endpoint_host" text;--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "model_digest" text;--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "sent_messages" integer;--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "dropped_messages" integer;--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "client_kind" text;--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "client_name" text;--> statement-breakpoint
CREATE INDEX "generations_message_idx" ON "generations" USING btree ("message_id");