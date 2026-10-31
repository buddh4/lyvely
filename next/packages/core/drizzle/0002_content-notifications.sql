-- Identifiers and routing metadata only: models are loaded by the application after commit.
CREATE FUNCTION notify_content_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  previous jsonb;
  current_row jsonb;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    previous := jsonb_build_object('id', OLD.id, 'pid', OLD.pid, 'type', OLD.type,
      'visibility', OLD.visibility, 'deleted', OLD.deleted_at IS NOT NULL);
  END IF;
  IF TG_OP <> 'DELETE' THEN
    current_row := jsonb_build_object('id', NEW.id, 'pid', NEW.pid, 'type', NEW.type,
      'visibility', NEW.visibility, 'deleted', NEW.deleted_at IS NOT NULL);
  END IF;
  PERFORM pg_notify('lyvely_content', jsonb_build_object(
    'operation', TG_OP, 'previous', previous, 'current', current_row)::text);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER content_change AFTER INSERT OR UPDATE OR DELETE ON content
FOR EACH ROW EXECUTE FUNCTION notify_content_change();
