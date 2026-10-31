CREATE TABLE "poll_votes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"oid" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cid" uuid NOT NULL,
	"uid" uuid NOT NULL,
	"option_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_cid_content_id_fk" FOREIGN KEY ("cid") REFERENCES "public"."content"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_uid_users_id_fk" FOREIGN KEY ("uid") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "poll_votes_cid_uid_idx" ON "poll_votes" USING btree ("cid","uid");