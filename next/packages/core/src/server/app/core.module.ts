import { findMigrations } from '../db/migrations';
import { tableEvent } from '../db/table-crud';
import { content } from '../content/content.tables';
import { findContent, removeGroupFromContent } from '../content/content.service';
import { memberGroups } from '../workspaces/workspaces.tables';
import { notify } from '../notifications/notifications.service';
import { ContentDeletePolicy, ContentWritePolicy } from '../content/content.middleware';
import { contentLive } from '../content/content.live';
import { usersLive } from '../users/users.live';
import { workspacesLive } from '../workspaces/workspaces.live';
import { memberGroupMembersLive, memberGroupsLive } from '../workspaces/groups.live';
import { defineModule } from '../modules/define-module';
import { CORE_MODULE_ID, CorePermissions } from '@/shared';

/** Core registrations. Its router is mounted at the root, see `coreRouter`. */
export const coreModule = defineModule({
  id: CORE_MODULE_ID,
  permissions: CorePermissions,
  policies: [ContentWritePolicy, ContentDeletePolicy],
  liveEntities: [contentLive, workspacesLive, usersLive, memberGroupsLive, memberGroupMembersLive],
  migrations: findMigrations(import.meta.url),

  setup(platform) {
    // Content stores member group ids in its permission grants.
    platform.events.on(tableEvent(memberGroups, 'deleted'), ({ db, row }) =>
      removeGroupFromContent(db, row)
    );

    // Tells authors about replies by others, after the reply commits.
    platform.events.on(tableEvent(content, 'created'), ({ row, actor, afterCommit }) => {
      if (!row.parentId || !actor) return;
      afterCommit(async (db) => {
        const parent = await findContent(db, row.wid, row.parentId!);
        if (!parent) return;
        await notify(db, platform.live, {
          uids: [parent.createdBy],
          type: 'content.replied',
          params: {
            author: actor.displayName,
            text: (row.title || row.text || '').slice(0, 100),
          },
          route: { path: `/stream/${parent.id}`, wid: row.wid },
          wid: row.wid,
          actorId: actor.id,
        });
      });
    });
  },
});
