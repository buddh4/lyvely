ALTER TABLE "content" ADD COLUMN "child_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE content AS parent SET child_count = replies.total
FROM (
  SELECT parent_id, count(*) AS total FROM content WHERE parent_id IS NOT NULL AND deleted_at IS NULL GROUP BY parent_id
) AS replies
WHERE parent.id = replies.parent_id;
