CREATE TABLE "task_user_states" (
	"id" uuid PRIMARY KEY NOT NULL,
	"oid" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"wid" uuid NOT NULL,
	"cid" uuid NOT NULL,
	"uid" uuid NOT NULL,
	"done_tid" text,
	"done_at" timestamp with time zone,
	"timer" jsonb DEFAULT '{"spans":[]}'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "task_user_states" ADD CONSTRAINT "task_user_states_wid_workspaces_id_fk" FOREIGN KEY ("wid") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_user_states" ADD CONSTRAINT "task_user_states_cid_content_id_fk" FOREIGN KEY ("cid") REFERENCES "public"."content"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_user_states" ADD CONSTRAINT "task_user_states_uid_users_id_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "task_user_states_cid_uid_idx" ON "task_user_states" USING btree ("cid","uid");