-- Arguments: channel, JSON mapping of payload keys to column names, optional soft-delete column.
-- Only explicitly selected metadata is exposed; full rows remain in the database.
CREATE FUNCTION notify_entity_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  column_map jsonb := COALESCE(TG_ARGV[1], '{"id":"id"}')::jsonb;
  deleted_column text := NULLIF(TG_ARGV[2], '');
  row_data jsonb;
  metadata jsonb;
  previous jsonb;
  current_row jsonb;
  field record;
  row_index integer;
BEGIN
  IF TG_NARGS < 1 OR NULLIF(TG_ARGV[0], '') IS NULL THEN
    RAISE EXCEPTION 'notify_entity_change requires a notification channel';
  END IF;
  IF jsonb_typeof(column_map) <> 'object' OR column_map ? 'deleted' THEN
    RAISE EXCEPTION 'notify_entity_change requires a column mapping object; deleted is reserved';
  END IF;

  -- Convert records to JSON so tables need not share column names or even have a soft-delete column.
  FOR row_index IN 0..1 LOOP
    IF row_index = 0 THEN
      IF TG_OP = 'INSERT' THEN CONTINUE; END IF;
      row_data := to_jsonb(OLD);
    ELSE
      IF TG_OP = 'DELETE' THEN CONTINUE; END IF;
      row_data := to_jsonb(NEW);
    END IF;

    metadata := '{}'::jsonb;
    FOR field IN SELECT key, value FROM jsonb_each(column_map) LOOP
      IF jsonb_typeof(field.value) <> 'string' OR NOT (row_data ? (field.value #>> '{}')) THEN
        RAISE EXCEPTION 'Invalid notification column mapping % on %.%', field.key, TG_TABLE_SCHEMA, TG_TABLE_NAME;
      END IF;
      metadata := metadata || jsonb_build_object(field.key, row_data -> (field.value #>> '{}'));
    END LOOP;

    IF deleted_column IS NOT NULL AND NOT (row_data ? deleted_column) THEN
      RAISE EXCEPTION 'Unknown soft-delete column % on %.%', deleted_column, TG_TABLE_SCHEMA, TG_TABLE_NAME;
    END IF;
    metadata := metadata || jsonb_build_object('deleted',
      deleted_column IS NOT NULL AND (row_data -> deleted_column) <> 'null'::jsonb);

    IF row_index = 0 THEN previous := metadata;
    ELSE current_row := metadata;
    END IF;
  END LOOP;

  PERFORM pg_notify(TG_ARGV[0], jsonb_build_object(
    'schema', TG_TABLE_SCHEMA, 'table', TG_TABLE_NAME,
    'operation', TG_OP, 'previous', previous, 'current', current_row)::text);
  RETURN NULL;
END;
$$;
--> statement-breakpoint
DROP TRIGGER content_change ON content;
--> statement-breakpoint
CREATE TRIGGER content_change AFTER INSERT OR UPDATE OR DELETE ON content
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_content',
  '{"id":"id","pid":"pid","type":"type","visibility":"visibility"}',
  'deleted_at'
);
--> statement-breakpoint
DROP FUNCTION notify_content_change();
