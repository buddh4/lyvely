import { defineConfig } from 'drizzle-kit';

// Core migrations ship with the package and run before every module's own migrations.
export default defineConfig({
  dialect: 'postgresql',
  schema: ['./src/server/db/schema.ts'],
  out: './drizzle',
});
