-- All live entities notify one channel; the payload's `table` routes the change. Payload keys are the filterable
-- fields of the live entity, so subscriptions can be matched without loading the row.
DROP TRIGGER content_change ON content;--> statement-breakpoint
CREATE TRIGGER content_change AFTER INSERT OR UPDATE OR DELETE ON content
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_entities',
  '{"id":"id","wid":"wid","type":"type","visibility":"visibility","parentId":"parent_id","createdBy":"created_by"}',
  'deleted_at'
);--> statement-breakpoint
DROP TRIGGER workspace_change ON workspaces;--> statement-breakpoint
CREATE TRIGGER workspace_change AFTER INSERT OR UPDATE OR DELETE ON workspaces
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_entities',
  '{"id":"id","type":"type","visibility":"visibility","handle":"handle","ownerId":"owner_id"}'
);--> statement-breakpoint
-- Memberships are not synced themselves; they change what a user may see.
DROP TRIGGER membership_change ON memberships;--> statement-breakpoint
CREATE TRIGGER membership_change AFTER INSERT OR UPDATE OR DELETE ON memberships
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_entities', '{"id":"id","wid":"wid","uid":"uid","role":"role"}'
);--> statement-breakpoint
CREATE TRIGGER user_change AFTER INSERT OR UPDATE OR DELETE ON users
FOR EACH ROW EXECUTE FUNCTION notify_entity_change('lyvely_entities', '{"id":"id"}');
