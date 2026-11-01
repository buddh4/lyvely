-- "Profiles" are renamed to "workspaces": the table, the foreign key columns, and every index, constraint and
-- notification trigger whose definition names them. Data is kept.
ALTER TABLE "profiles" RENAME TO "workspaces";--> statement-breakpoint
ALTER INDEX "profiles_handle_idx" RENAME TO "workspaces_handle_idx";--> statement-breakpoint
ALTER TABLE "workspaces" RENAME CONSTRAINT "profiles_owner_id_users_id_fk" TO "workspaces_owner_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "workspaces" RENAME CONSTRAINT "profiles_pkey" TO "workspaces_pkey";--> statement-breakpoint
ALTER TABLE "content" RENAME COLUMN "pid" TO "wid";--> statement-breakpoint
ALTER TABLE "content" RENAME CONSTRAINT "content_pid_profiles_id_fk" TO "content_wid_workspaces_id_fk";--> statement-breakpoint
ALTER INDEX "content_pid_stream_idx" RENAME TO "content_wid_stream_idx";--> statement-breakpoint
ALTER INDEX "content_pid_type_stream_idx" RENAME TO "content_wid_type_stream_idx";--> statement-breakpoint
ALTER TABLE "memberships" RENAME COLUMN "pid" TO "wid";--> statement-breakpoint
ALTER TABLE "memberships" RENAME CONSTRAINT "memberships_pid_profiles_id_fk" TO "memberships_wid_workspaces_id_fk";--> statement-breakpoint
ALTER INDEX "memberships_pid_uid_idx" RENAME TO "memberships_wid_uid_idx";--> statement-breakpoint
-- Triggers pass column names as arguments, so they are recreated with the new names and channel.
DROP TRIGGER content_change ON content;--> statement-breakpoint
CREATE TRIGGER content_change AFTER INSERT OR UPDATE OR DELETE ON content
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_content',
  '{"id":"id","wid":"wid","type":"type","visibility":"visibility"}',
  'deleted_at'
);--> statement-breakpoint
DROP TRIGGER profile_change ON workspaces;--> statement-breakpoint
CREATE TRIGGER workspace_change AFTER INSERT OR UPDATE OR DELETE ON workspaces
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_workspaces', '{"id":"id","wid":"id","visibility":"visibility"}'
);--> statement-breakpoint
DROP TRIGGER membership_change ON memberships;--> statement-breakpoint
CREATE TRIGGER membership_change AFTER INSERT OR UPDATE OR DELETE ON memberships
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_workspaces', '{"id":"id","wid":"wid"}'
);
