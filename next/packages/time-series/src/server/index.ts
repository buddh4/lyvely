export * from './time-series.tables';
export * from './time-series.service';
export * from './time-series.procedures';

import { defineModule, findMigrations } from '@lyvely/core/server';

/** Owns the values table; list it before the modules recording values, e.g. habits and journals. */
export const timeSeriesModule = defineModule({
  id: 'time-series',
  migrations: findMigrations(import.meta.url),
});
export * from './time-series.charts';
