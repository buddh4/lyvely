import { z } from 'zod';
import type { Database } from '../db/database';
import type { LiveChange } from './live-entity';
import type { LiveSync } from './live-sync';

/** Channel of all live entity triggers, see `notify_entity_change`. */
export const ENTITY_CHANNEL = 'lyvely_entities';

const accessValues = z.record(z.string(), z.unknown());
const changeSchema = z.object({
  table: z.string(),
  operation: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  previous: accessValues.nullable(),
  current: accessValues.nullable(),
  changed: z.array(z.string()).nullable(),
});

/** One database session watches all live entities and passes their changes to `sync`. */
export async function watchEntityChanges(
  database: Database,
  sync: LiveSync
): Promise<() => Promise<void>> {
  let pending: Promise<unknown> = Promise.resolve();
  let stopped = false;
  function enqueue(task: () => Promise<void>) {
    pending = sync
      .run(async () => {
        if (!stopped) {
          await task();
        }
      })
      .catch((error) => {
        sync.log.error(
          { err: error },
          'Database entity notification processing failed; reloading subscribers'
        );
        if (!stopped) {
          pending = sync
            .resync()
            .catch((resyncError) => sync.log.error({ err: resyncError }, 'Live resync failed'));
        }
      });
  }

  const unlisten = await database.listen(
    ENTITY_CHANNEL,
    (payload) =>
      enqueue(async () => {
        await sync.dispatch(changeSchema.parse(JSON.parse(payload)) as LiveChange, database.db);
      }),
    // Notifications sent while reconnecting are lost.
    () => enqueue(() => sync.resyncNow())
  );

  return async () => {
    stopped = true;
    await unlisten();
    await pending;
  };
}
