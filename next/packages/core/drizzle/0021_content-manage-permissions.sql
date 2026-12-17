-- `content.manage` became the content permissions `content.write` and `content.delete`. Workspaces keep the role they
-- chose for it, unless they already set the new permissions; roles outside of their range fall back to the default.
UPDATE "workspaces"
SET "settings" = jsonb_set(
  jsonb_set(
    "settings",
    '{permissions,content.write}',
    COALESCE("settings" -> 'permissions' -> 'content.write', "settings" -> 'permissions' -> 'content.manage')
  ),
  '{permissions,content.delete}',
  COALESCE("settings" -> 'permissions' -> 'content.delete', "settings" -> 'permissions' -> 'content.manage')
) #- '{permissions,content.manage}'
WHERE "settings" -> 'permissions' ? 'content.manage';
