ALTER TABLE "member_group_members" ADD COLUMN "wid" uuid;--> statement-breakpoint
ALTER TABLE "member_group_members" ADD COLUMN "uid" uuid;--> statement-breakpoint
UPDATE "member_group_members" SET "wid" = m."wid", "uid" = m."uid" FROM "memberships" m WHERE m."id" = "member_group_members"."membership_id";--> statement-breakpoint
ALTER TABLE "member_group_members" ALTER COLUMN "wid" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "member_group_members" ALTER COLUMN "uid" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "member_group_members" ADD CONSTRAINT "member_group_members_wid_workspaces_id_fk" FOREIGN KEY ("wid") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member_group_members" ADD CONSTRAINT "member_group_members_uid_users_id_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "member_group_members_wid_idx" ON "member_group_members" USING btree ("wid");--> statement-breakpoint
-- Groups and their members are synced to clients, and a member's groups decide their permissions.
CREATE TRIGGER member_group_change AFTER INSERT OR UPDATE OR DELETE ON member_groups
FOR EACH ROW EXECUTE FUNCTION notify_entity_change('lyvely_entities', '{"id":"id","wid":"wid"}');--> statement-breakpoint
CREATE TRIGGER member_group_member_change AFTER INSERT OR UPDATE OR DELETE ON member_group_members
FOR EACH ROW EXECUTE FUNCTION notify_entity_change('lyvely_entities', '{"id":"id","wid":"wid","uid":"uid","groupId":"group_id"}');
