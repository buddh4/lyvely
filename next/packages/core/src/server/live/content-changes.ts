import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { roleOfLevel, PROFILE_ROLES, type ContentChangedEvent } from '@/shared';
import { toContentModel } from '../content/content.service';
import { content } from '../content/content.tables';
import type { Database } from '../db/database';
import type { LiveBus } from './live.bus';

const routing = z.object({
  id: z.uuid(), pid: z.uuid(), type: z.string(),
  visibility: z.number().int().min(0).max(PROFILE_ROLES.length - 1),
  deleted: z.boolean(),
});
const changeSchema = z.object({
  operation: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  previous: routing.nullable(),
  current: routing.nullable(),
});

/** Serializes processing, so a slower row lookup cannot overtake a later notification. */
export async function watchContentChanges(database: Database, live: LiveBus): Promise<() => Promise<void>> {
  let pending = Promise.resolve();
  let stopped = false;
  function enqueue(run: () => Promise<void> | void) {
    pending = pending.then(async () => {
      if (!stopped) await run();
    }).catch((error) => {
      console.error('Content notification processing failed; reloading subscribers', error);
      if (!stopped) live.resyncProfiles();
    });
  }

  const unlisten = await database.listen('lyvely_content', (payload) => enqueue(async () => {
    const change = changeSchema.parse(JSON.parse(payload));
    const previous = change.previous;
    const current = change.current;
    // Remove cached copies from the old audience on deletion, visibility/type changes or profile moves.
    if (previous && !previous.deleted && (!current || current.deleted ||
      previous.pid !== current.pid || previous.visibility !== current.visibility || previous.type !== current.type)) {
      live.publishProfileEvent<ContentChangedEvent>({
        kind: 'content.changed', action: 'deleted', cid: previous.id, pid: previous.pid,
        contentType: previous.type, visibility: roleOfLevel(previous.visibility), model: null,
      });
    }
    if (!current || current.deleted) return;

    const [row] = await database.db.select().from(content).where(eq(content.id, current.id)).limit(1);
    // Later transactions may already have changed the row: only publish its current, authorized state.
    if (!row || row.deletedAt) return;
    live.publishProfileEvent<ContentChangedEvent>({
      kind: 'content.changed', action: change.operation === 'INSERT' ? 'created' : 'updated',
      cid: row.id, pid: row.pid, contentType: row.type,
      visibility: roleOfLevel(row.visibility), model: toContentModel(row),
    });
  }), () => enqueue(() => live.resyncProfiles()));

  return async () => {
    stopped = true;
    await unlisten();
    await pending;
  };
}
