ALTER TABLE "invoice" ADD COLUMN "scope_text" text;--> statement-breakpoint
ALTER TABLE "invoice" ADD COLUMN "comments" jsonb DEFAULT '[]' NOT NULL;