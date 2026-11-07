-- Live sync matches filters on the reloaded row, so payloads only carry what can't be reloaded: the old and new
-- values of the columns that decide access (the column mapping) and the names of the columns an UPDATE changed.
-- Arguments: channel, JSON mapping of payload keys to column names, optional soft-delete column.
CREATE OR REPLACE FUNCTION notify_entity_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  column_map jsonb := COALESCE(TG_ARGV[1], '{"id":"id"}')::jsonb;
  deleted_column text := NULLIF(TG_ARGV[2], '');
  old_data jsonb;
  new_data jsonb;
  row_data jsonb;
  metadata jsonb;
  previous jsonb;
  current_row jsonb;
  changed jsonb;
  field record;
  row_index integer;
BEGIN
  IF TG_NARGS < 1 OR NULLIF(TG_ARGV[0], '') IS NULL THEN
    RAISE EXCEPTION 'notify_entity_change requires a notification channel';
  END IF;
  IF jsonb_typeof(column_map) <> 'object' OR column_map ? 'deleted' THEN
    RAISE EXCEPTION 'notify_entity_change requires a column mapping object; deleted is reserved';
  END IF;

  IF TG_OP <> 'INSERT' THEN old_data := to_jsonb(OLD); END IF;
  IF TG_OP <> 'DELETE' THEN new_data := to_jsonb(NEW); END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT COALESCE(jsonb_agg(new_column.key ORDER BY new_column.key), '[]'::jsonb) INTO changed
    FROM jsonb_each(new_data) AS new_column
    WHERE new_column.value IS DISTINCT FROM old_data -> new_column.key;
    -- Nothing a subscriber could see changed.
    IF changed = '[]'::jsonb THEN RETURN NULL; END IF;
  END IF;

  -- Convert records to JSON so tables need not share column names or even have a soft-delete column.
  FOR row_index IN 0..1 LOOP
    row_data := CASE row_index WHEN 0 THEN old_data ELSE new_data END;
    IF row_data IS NULL THEN CONTINUE; END IF;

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
    'schema', TG_TABLE_SCHEMA, 'table', TG_TABLE_NAME, 'operation', TG_OP,
    'previous', previous, 'current', current_row, 'changed', changed)::text);
  RETURN NULL;
END;
$$;--> statement-breakpoint
-- Mappings hold `id` and the entity's `accessColumns` only.
DROP TRIGGER content_change ON content;--> statement-breakpoint
CREATE TRIGGER content_change AFTER INSERT OR UPDATE OR DELETE ON content
FOR EACH ROW EXECUTE FUNCTION notify_entity_change(
  'lyvely_entities', '{"id":"id","wid":"wid","visibility":"visibility"}', 'deleted_at'
);--> statement-breakpoint
DROP TRIGGER workspace_change ON workspaces;--> statement-breakpoint
CREATE TRIGGER workspace_change AFTER INSERT OR UPDATE OR DELETE ON workspaces
FOR EACH ROW EXECUTE FUNCTION notify_entity_change('lyvely_entities', '{"id":"id","visibility":"visibility"}');
