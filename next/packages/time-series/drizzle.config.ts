import { defineConfig } from 'drizzle-kit';

// Migrations of the time series table, shared by the modules recording values; core tables are migrated by core.
export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/server/time-series.tables.ts'],
  out: './drizzle',
});
