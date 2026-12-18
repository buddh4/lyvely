import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { eq, sql } from 'drizzle-orm';
import { afterAll, expect, it } from 'vitest';
import { createTestDatabase } from '../../testing';
import { users } from '../users/users.tables';
import { workspaces, type WorkspaceSettings } from '../workspaces/workspaces.tables';

const migrationsFolder = fileURLToPath(new URL('../../../drizzle', import.meta.url));
const migration = readFileSync(`${migrationsFolder}/0021_content-manage-permissions.sql`, 'utf8');
const database = await createTestDatabase();
afterAll(() => database.close());

it('moves the role of content.manage to content.write and content.delete', async () => {
  await database.migrate(migrationsFolder);
  const { db } = database;
  const [owner] = await db
    .insert(users)
    .values({ email: 'm@lyvely.test', displayName: 'M', passwordHash: 'x' })
    .returning();
  const insert = (handle: string, settings: WorkspaceSettings) =>
    db
      .insert(workspaces)
      .values({ name: handle, handle, type: 'group', visibility: 3, ownerId: owner!.id, settings })
      .returning({ id: workspaces.id });
  const [moved] = await insert('moved', {
    permissions: { 'content.manage': 'member' as never, 'tags.manage': 'admin' },
  });
  const [kept] = await insert('kept', {
    permissions: { 'content.manage': 'member' as never, 'content.write': 'author' },
  });

  await db.execute(sql.raw(migration));

  const settingsOf = async (id: string) =>
    (
      await db
        .select({ settings: workspaces.settings })
        .from(workspaces)
        .where(eq(workspaces.id, id))
    )[0]!.settings;
  expect(await settingsOf(moved!.id)).toEqual({
    permissions: { 'tags.manage': 'admin', 'content.write': 'member', 'content.delete': 'member' },
  });
  expect(await settingsOf(kept!.id)).toEqual({
    permissions: { 'content.write': 'author', 'content.delete': 'member' },
  });
});
