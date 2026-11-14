import { defineConfig } from 'drizzle-kit';

// Migrations of the tasks module's own tables; core tables are migrated by core.
export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/server/tasks.tables.ts'],
  out: './drizzle',
});
