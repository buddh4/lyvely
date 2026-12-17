ALTER TABLE "content" ADD COLUMN "manager_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "assignee_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "content" ADD COLUMN "permissions" jsonb DEFAULT '{}'::jsonb NOT NULL;