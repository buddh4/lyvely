import { ORPCError, os } from '@orpc/server';
import { definePolicy } from '../platform/policies';
import { can, type ContentContext, type WorkspaceContext } from '../rpc/procedures';
import { ContentDeletePermission, ContentWritePermission, canSee, roleOfLevel } from '@/shared';
import { findContent } from './content.service';

export type ContentAction = 'read' | 'write' | 'delete';

export type ContentPolicyContext = ContentContext;

/** Who may edit content: by default, who has the `content.write` permission. Projects can replace it. */
export const ContentWritePolicy = definePolicy<ContentPolicyContext>('content.write', (context) =>
  can(context, ContentWritePermission)
);

/** Who may delete content: by default, who has the `content.delete` permission. Projects can replace it. */
export const ContentDeletePolicy = definePolicy<ContentPolicyContext>('content.delete', (context) =>
  can(context, ContentDeletePermission)
);

/**
 * Loads content of the current workspace by the mapped input and checks the viewer may perform `action`.
 * Must run after `requireWorkspace`. Read checks the content's visibility, write `ContentWritePolicy` and delete
 * `ContentDeletePolicy`.
 */
export const requireContent = (action: ContentAction, type?: string) =>
  os.$context<WorkspaceContext>().middleware(async ({ context, next }, cid: string) => {
    const row = await findContent(context.db, context.workspace.id, cid, type);
    if (!row || !canSee(context.role, roleOfLevel(row.visibility))) {
      throw new ORPCError('NOT_FOUND', { message: 'Content not found' });
    }
    const policy =
      action === 'write'
        ? ContentWritePolicy
        : action === 'delete'
          ? ContentDeletePolicy
          : undefined;
    if (policy && !(await context.platform.checkPolicy(policy, { ...context, content: row }))) {
      throw new ORPCError('FORBIDDEN');
    }

    return next({ context: { content: row } });
  });
