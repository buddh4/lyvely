import {
  roleLevel,
  SYSTEM_MESSAGE_TYPE,
  type ContentModel,
  type SystemMessageConfig,
} from '@/shared';
import type { Db } from '../db/database';
import { content } from '../content/content.tables';
import { toContentModel } from '../content/content.service';

/**
 * Posts a message of the platform into a workspace stream, e.g. a welcome. `title` and `text` are translation keys
 * that clients fill with `params`. It has no procedures: users can't create or edit system messages.
 */
export async function createSystemMessage(
  db: Db,
  input: {
    workspace: { id: string; oid: string | null };
    /** The user it is shown to as their own entry, e.g. the owner of a private workspace. */
    uid: string;
    title?: string;
    text: string;
    params?: Record<string, string>;
  }
): Promise<ContentModel<typeof SYSTEM_MESSAGE_TYPE, SystemMessageConfig>> {
  const [row] = await db
    .insert(content)
    .values({
      wid: input.workspace.id,
      oid: input.workspace.oid,
      type: SYSTEM_MESSAGE_TYPE,
      title: input.title ?? null,
      text: input.text,
      config: { params: input.params ?? {} } satisfies SystemMessageConfig,
      state: {},
      visibility: roleLevel('member'),
      createdBy: input.uid,
      streamAt: new Date(),
    })
    .returning();
  return toContentModel(row!);
}
