import { findMigrations } from '../db/migrations';
import { ContentWritePolicy } from '../content/content.middleware';
import { contentLive } from '../content/content.live';
import { usersLive } from '../users/users.live';
import { workspacesLive } from '../workspaces/workspaces.live';
import { defineModule } from '../modules/define-module';
import { CORE_MODULE_ID, CorePermissions } from '@/shared';

/** Core registrations. Its router is mounted at the root, see `coreRouter`. */
export const coreModule = defineModule({
  id: CORE_MODULE_ID,
  permissions: CorePermissions,
  policies: [ContentWritePolicy],
  liveEntities: [contentLive, workspacesLive, usersLive],
  migrations: findMigrations(import.meta.url),
});
