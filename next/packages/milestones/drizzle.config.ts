import { defineConfig } from 'drizzle-kit';

// Migrations of the milestones module's own tables; core tables are migrated by core.
export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/server/milestones.tables.ts'],
  out: './drizzle',
});
