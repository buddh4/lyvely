CREATE TRIGGER profile_change AFTER INSERT OR UPDATE OR DELETE ON profiles
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_profiles', '{"id":"id","pid":"id","visibility":"visibility"}'
);
--> statement-breakpoint
-- Role changes affect both content access and the viewer-dependent profile model.
CREATE TRIGGER membership_change AFTER INSERT OR UPDATE OR DELETE ON memberships
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_profiles', '{"id":"id","pid":"pid"}'
);
