import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { roleOfLevel, WORKSPACE_ROLES, type ContentChangedEvent } from '@/shared';
import { toContentModel } from '../content/content.service';
import { content } from '../content/content.tables';
import type { Database } from '../db/database';
import type { LiveBus } from './live.bus';

const routing = z.object({
  id: z.uuid(), wid: z.uuid(), type: z.string(),
  visibility: z.number().int().min(0).max(WORKSPACE_ROLES.length - 1),
  deleted: z.boolean(),
});
const notificationSchema = z.object({
  schema: z.literal('public'), table: z.enum(['content', 'workspaces', 'memberships']),
  previous: z.object({ wid: z.uuid() }).passthrough().nullable(),
  current: z.object({ wid: z.uuid() }).passthrough().nullable(),
});
const changeSchema = z.object({
  operation: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  previous: routing.nullable(),
  current: routing.nullable(),
});

/** One database session watches all supported entity channels. Legacy content events share this source. */
export async function watchEntityChanges(database: Database, live: LiveBus): Promise<() => Promise<void>> {
  let pending = Promise.resolve();
  let stopped = false;
  function enqueue(run: () => Promise<void> | void) {
    pending = pending.then(async () => {
      if (!stopped) {
        await run();
      }
    }).catch((error) => {
      console.error('Database entity notification processing failed; reloading subscribers', error);
      if (!stopped) {
        live.resyncWorkspaces();
      }
    });
  }

  const unlisten = await database.listen(['lyvely_content', 'lyvely_workspaces'], (payload) => enqueue(async () => {
    const parsed: unknown = JSON.parse(payload);
    const notification = notificationSchema.parse(parsed);
    const wids = new Set([notification.previous?.wid, notification.current?.wid]);
    for (const wid of wids) {
      if (!wid) continue;
      live.invalidateEntities('content', wid);
      if (notification.table !== 'content') {
        live.invalidateEntities('workspaces', wid);
      }
    }
    if (notification.table !== 'content') return;
    const change = changeSchema.parse(parsed);
    const previous = change.previous;
    const current = change.current;
    // Remove cached copies from the old audience on deletion, visibility/type changes or workspace moves.
    if (previous && !previous.deleted && (!current || current.deleted ||
      previous.wid !== current.wid || previous.visibility !== current.visibility || previous.type !== current.type)) {
      live.publishWorkspaceEvent<ContentChangedEvent>({
        kind: 'content.changed', action: 'deleted', cid: previous.id, wid: previous.wid,
        contentType: previous.type, visibility: roleOfLevel(previous.visibility), model: null,
      });
    }
    if (!current || current.deleted) return;

    const [row] = await database.db.select().from(content).where(eq(content.id, current.id)).limit(1);
    // Later transactions may already have changed the row: only publish its current, authorized state.
    if (!row || row.deletedAt) return;
    live.publishWorkspaceEvent<ContentChangedEvent>({
      kind: 'content.changed', action: change.operation === 'INSERT' ? 'created' : 'updated',
      cid: row.id, wid: row.wid, contentType: row.type,
      visibility: roleOfLevel(row.visibility), model: toContentModel(row),
    });
  }), () => enqueue(() => live.resyncWorkspaces()));

  return async () => {
    stopped = true;
    await unlisten();
    await pending;
  };
}
