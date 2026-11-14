CREATE TABLE "milestone_relations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"oid" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"wid" uuid NOT NULL,
	"cid" uuid NOT NULL,
	"mid" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "milestone_relations" ADD CONSTRAINT "milestone_relations_wid_workspaces_id_fk" FOREIGN KEY ("wid") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_relations" ADD CONSTRAINT "milestone_relations_cid_content_id_fk" FOREIGN KEY ("cid") REFERENCES "public"."content"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_relations" ADD CONSTRAINT "milestone_relations_mid_content_id_fk" FOREIGN KEY ("mid") REFERENCES "public"."content"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "milestone_relations_cid_idx" ON "milestone_relations" USING btree ("cid");--> statement-breakpoint
CREATE INDEX "milestone_relations_mid_idx" ON "milestone_relations" USING btree ("mid");