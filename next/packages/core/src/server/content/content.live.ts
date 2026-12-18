import { gte } from 'drizzle-orm';
import { roleLevel } from '@/shared';
import { defineWorkspaceLiveEntity } from '../workspaces/workspaces.live';
import { toContentModel } from './content.service';
import { content } from './content.tables';

export const contentLive = defineWorkspaceLiveEntity({
  table: content,
  accessColumns: ['visibility'],
  deletedAt: content.deletedAt,
  toModel: (row) => toContentModel(row),
  where: (_params, role) => gte(content.visibility, roleLevel(role)),
  matches: (values, _params, role) => (values.visibility as number) >= roleLevel(role),
});
