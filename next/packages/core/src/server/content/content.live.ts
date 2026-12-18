import { and, eq, gte } from 'drizzle-orm';
import { roleLevel } from '@/shared';
import { defineLiveEntity, defineLiveScope } from '../live/live-entity';
import { workspaceAccessScope } from '../workspaces/workspaces.live';
import { toContentModel } from './content.service';
import { content } from './content.tables';

export const contentLive = defineLiveEntity({
  name: 'content',
  table: content,
  accessColumns: ['wid', 'visibility'],
  partitionField: 'wid',
  deletedAt: content.deletedAt,
  toModel: (row) => toContentModel(row),
  scopes: {
    /** Content of one workspace the viewer may see. */
    workspace: defineLiveScope({
      ...workspaceAccessScope,
      where: ({ wid }, role) =>
        and(eq(content.wid, wid), gte(content.visibility, roleLevel(role)))!,
      matches: (values, { wid }, role) =>
        values.wid === wid && (values.visibility as number) >= roleLevel(role),
    }),
  },
});
