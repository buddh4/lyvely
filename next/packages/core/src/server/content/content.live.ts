import { and, eq, gte } from 'drizzle-orm';
import { roleLevel, type WorkspaceRole } from '@/shared';
import type { LiveEntityOf, LiveScopeOf } from '../live/live-entity';
import { workspaceAccessScope } from '../workspaces/workspaces.live';
import { toContentModel } from './content.service';
import { content, type ContentRow } from './content.tables';

export const contentLive = {
  name: 'content',
  table: content,
  accessColumns: ['wid', 'visibility'],
  partitionField: 'wid',
  deletedAt: content.deletedAt,
  toModel: (row) => toContentModel(row),
  scopes: {
    /** Content of one workspace the viewer may see. */
    workspace: {
      ...workspaceAccessScope,
      where: ({ wid }, role) => and(eq(content.wid, wid), gte(content.visibility, roleLevel(role)))!,
      matches: (values, { wid }, role) => values.wid === wid && (values.visibility as number) >= roleLevel(role),
    } satisfies LiveScopeOf<'content', 'workspace', ContentRow, WorkspaceRole>,
  },
} satisfies LiveEntityOf<'content', ContentRow>;
