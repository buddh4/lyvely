CREATE TABLE "data_points" (
	"id" uuid PRIMARY KEY NOT NULL,
	"oid" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"wid" uuid NOT NULL,
	"cid" uuid NOT NULL,
	"uid" uuid,
	"tid" text NOT NULL,
	"interval" smallint NOT NULL,
	"date" date NOT NULL,
	"value_type" text NOT NULL,
	"value" jsonb NOT NULL,
	CONSTRAINT "data_points_cid_uid_tid_key" UNIQUE NULLS NOT DISTINCT("cid","uid","tid")
);
--> statement-breakpoint
ALTER TABLE "data_points" ADD CONSTRAINT "data_points_wid_workspaces_id_fk" FOREIGN KEY ("wid") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_points" ADD CONSTRAINT "data_points_cid_content_id_fk" FOREIGN KEY ("cid") REFERENCES "public"."content"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "data_points" ADD CONSTRAINT "data_points_uid_users_id_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "data_points_wid_tid_idx" ON "data_points" USING btree ("wid","tid");