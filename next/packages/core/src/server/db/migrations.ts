import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Finds the nearest `drizzle` migrations folder above a module file, so it resolves both from source and from a
 * built package. Usage in a module: `migrations: findMigrations(import.meta.url)`.
 */
export function findMigrations(fromUrl: string, folderName = 'drizzle'): string {
  let dir = dirname(fileURLToPath(fromUrl));
  while (true) {
    const candidate = join(dir, folderName);
    if (existsSync(join(candidate, 'meta', '_journal.json'))) return candidate;

    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`No ${folderName}/meta/_journal.json found above ${fromUrl}`);
    }
    dir = parent;
  }
}

/** Migration table of a module. Core keeps drizzle's default name. */
export function migrationsTable(moduleId: string): string | undefined {
  return moduleId === 'core'
    ? undefined
    : `__drizzle_migrations_${moduleId.replace(/[^a-z0-9_]/gi, '_')}`;
}
