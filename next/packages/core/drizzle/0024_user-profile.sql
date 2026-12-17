ALTER TABLE "users" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "memberships" DROP COLUMN "display_name";--> statement-breakpoint
ALTER TABLE "memberships" DROP COLUMN "description";--> statement-breakpoint
ALTER TABLE "memberships" DROP COLUMN "avatar_type";--> statement-breakpoint
ALTER TABLE "memberships" DROP COLUMN "avatar_updated_at";