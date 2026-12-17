CREATE TABLE "follows" (
	"id" uuid PRIMARY KEY NOT NULL,
	"oid" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"wid" uuid NOT NULL,
	"uid" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_wid_workspaces_id_fk" FOREIGN KEY ("wid") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_uid_users_id_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "follows_wid_uid_idx" ON "follows" USING btree ("wid","uid");--> statement-breakpoint
CREATE INDEX "follows_uid_idx" ON "follows" USING btree ("uid");--> statement-breakpoint
-- Follows are not synced themselves; like memberships, they change what a user may see.
CREATE TRIGGER follow_change AFTER INSERT OR UPDATE OR DELETE ON follows
FOR EACH ROW EXECUTE FUNCTION notify_entity_change('lyvely_entities', '{"id":"id","wid":"wid","uid":"uid"}');--> statement-breakpoint
-- The organization of a workspace decides who has the role `organization` in it.
DROP TRIGGER workspace_change ON workspaces;--> statement-breakpoint
CREATE TRIGGER workspace_change AFTER INSERT OR UPDATE OR DELETE ON workspaces
FOR EACH ROW EXECUTE FUNCTION notify_entity_change('lyvely_entities', '{"id":"id","visibility":"visibility","oid":"oid"}');
