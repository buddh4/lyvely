import { ORPCError, os } from '@orpc/server';
import { definePolicy } from '../platform/policies';
import { can, type WorkspaceContext } from '../rpc/procedures';
import { ContentManagePermission, canSee, hasRole, roleOfLevel } from '@/shared';
import { findContent } from './content.service';
import type { ContentRow } from './content.tables';

export type ContentAction = 'read' | 'write' | 'delete';

export interface ContentPolicyContext extends WorkspaceContext {
  content: ContentRow;
}

/** Who may edit and delete content: its author while still a member, or holders of `content.manage`. */
export const ContentWritePolicy = definePolicy<ContentPolicyContext>('content.write', (context) => {
  if (!context.user || context.workspace.archivedAt) return false;
  if (can(context, ContentManagePermission)) return true;
  return context.content.createdBy === context.user.id && hasRole(context.role, 'member');
});

/**
 * Loads content of the current workspace by the mapped input and checks the viewer may perform `action`.
 * Must run after `requireWorkspace`. Read checks the content's visibility; write and delete `ContentWritePolicy`.
 */
export const requireContent = (action: ContentAction, type?: string) =>
  os.$context<WorkspaceContext>().middleware(async ({ context, next }, cid: string) => {
    const row = await findContent(context.db, context.workspace.id, cid, type);
    if (!row || !canSee(context.role, roleOfLevel(row.visibility))) {
      throw new ORPCError('NOT_FOUND', { message: 'Content not found' });
    }
    if (action !== 'read' && !(await context.platform.checkPolicy(ContentWritePolicy, { ...context, content: row }))) {
      throw new ORPCError('FORBIDDEN');
    }

    return next({ context: { content: row } });
  });
