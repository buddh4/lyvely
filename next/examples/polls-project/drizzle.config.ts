import { defineConfig } from 'drizzle-kit';

// The project generates migrations for its own modules only; installed packages ship theirs.
export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/modules/polls/tables.ts'],
  out: './src/modules/polls/drizzle',
});
