export * from './time-series.tables';
export * from './time-series.service';
export * from './time-series.procedures';
export * from './time-series.charts';

import { content, defineModule, findMigrations, tableEvent } from '@lyvely/core/server';
import { deleteDataPoints } from './time-series.service';

/** Owns the values table; list it before the modules recording values, e.g. habits and journals. */
export const timeSeriesModule = defineModule({
  id: 'time-series',
  migrations: findMigrations(import.meta.url),
  setup(platform) {
    // Forward soft-deletes of content to its data points with the same deletedAt timestamp.
    platform.events.on(tableEvent(content, 'deleted'), async ({ db, row, soft }) => {
      if (!soft) return;
      await deleteDataPoints(db, platform, row.id, row.deletedAt ?? undefined);
    });
  },
});
