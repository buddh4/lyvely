import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import { crudTransaction } from '../db/table-crud';
import type { LyvelyPlatform } from '../platform/platform';
import { tags, type TagRow } from './tags.tables';

const COLORS = [
  '#a855f7',
  '#3b82f6',
  '#14b8a6',
  '#22c55e',
  '#eab308',
  '#f97316',
  '#ef4444',
  '#ec4899',
];

export function toTagModel(row: TagRow) {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    description: row.description,
    archived: !!row.archivedAt,
  };
}

export type TagModel = ReturnType<typeof toTagModel>;

export async function listTags(db: Db, wid: string): Promise<TagModel[]> {
  const rows = await db.select().from(tags).where(eq(tags.wid, wid)).orderBy(asc(tags.name));
  return rows.map(toTagModel);
}

const byName = (wid: string, name: string) =>
  and(eq(tags.wid, wid), sql`lower(${tags.name}) = lower(${name})`);

export async function createTag(
  db: Db,
  platform: LyvelyPlatform,
  workspace: { id: string; oid: string | null },
  input: { name: string; color?: string; description?: string | null }
): Promise<Result<TagModel, 'name_taken'>> {
  const [existing] = await db.select().from(tags).where(byName(workspace.id, input.name)).limit(1);
  if (existing) return fail('name_taken');
  const color = input.color ?? COLORS[Math.floor(Math.random() * COLORS.length)]!;
  const row = await crudTransaction(db, platform, (_tx, crud) =>
    crud.insert(tags, {
      wid: workspace.id,
      oid: workspace.oid,
      name: input.name,
      color,
      description: input.description ?? null,
    })
  );
  return ok(toTagModel(row));
}

export async function updateTag(
  db: Db,
  platform: LyvelyPlatform,
  wid: string,
  id: string,
  changes: { name?: string; color?: string; description?: string | null; archived?: boolean }
): Promise<Result<TagModel, 'not_found' | 'name_taken'>> {
  if (changes.name) {
    const [existing] = await db.select().from(tags).where(byName(wid, changes.name)).limit(1);
    if (existing && existing.id !== id) return fail('name_taken');
  }
  const { archived, ...rest } = changes;
  const row = await crudTransaction(db, platform, (_tx, crud) =>
    crud.update(
      tags,
      id,
      {
        ...rest,
        ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }),
      },
      { where: eq(tags.wid, wid) }
    )
  );
  return row ? ok(toTagModel(row)) : fail('not_found');
}

/**
 * Ids of the named tags of a workspace, matched case-insensitively. With `create`, missing tags are created;
 * otherwise unknown names are left out.
 */
export async function resolveTagIds(
  db: Db,
  platform: LyvelyPlatform,
  workspace: { id: string; oid: string | null },
  names: string[],
  create: boolean
): Promise<string[]> {
  // The first spelling of a name wins.
  const byKey = new Map<string, string>();
  for (const name of names.map((n) => n.trim()).filter(Boolean)) {
    if (!byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
  }
  const unique = [...byKey.values()];
  if (!unique.length) return [];
  const existing = await db
    .select()
    .from(tags)
    .where(
      and(
        eq(tags.wid, workspace.id),
        inArray(
          sql`lower(${tags.name})`,
          unique.map((n) => n.toLowerCase())
        )
      )
    );
  const ids = existing.map((tag) => tag.id);
  if (create) {
    for (const name of unique.filter(
      (n) => !existing.some((tag) => tag.name.toLowerCase() === n.toLowerCase())
    )) {
      const created = await createTag(db, platform, workspace, { name });
      if (created.ok) ids.push(created.value.id);
    }
  }
  return ids;
}
