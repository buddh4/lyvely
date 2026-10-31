import { findMigrations } from '../db/migrations';
import { ContentWritePolicy } from '../content/content.middleware';
import { defineModule } from '../modules/define-module';
import { CORE_MODULE_ID, CorePermissions } from '@/shared';

/** Core registrations. Its router is mounted at the root, see `coreRouter`. */
export const coreModule = defineModule({
  id: CORE_MODULE_ID,
  permissions: CorePermissions,
  policies: [ContentWritePolicy],
  migrations: findMigrations(import.meta.url),
});
