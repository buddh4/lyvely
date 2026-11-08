ALTER TABLE "users" ADD COLUMN "avatar_type" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "avatar_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "avatar_type" text;--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "avatar_updated_at" timestamp with time zone;