import { and, eq, gte, inArray, isNull } from 'drizzle-orm';
import {
  content,
  crudTransaction,
  fail,
  findContent,
  ok,
  tableEvent,
  type ContentRow,
  type Db,
  type LyvelyPlatform,
  type Result,
} from '@lyvely/core/server';
import { canSee, roleLevel, roleOfLevel, type WorkspaceRole } from '@lyvely/core/shared';
import { MilestoneType } from '../shared';
import { milestoneRelations } from './milestones.tables';

export type SetMilestoneFailure = 'milestone_not_found' | 'not_relatable';

/** Assigns content to a milestone of its workspace the viewer may see, or removes it from its milestone. */
export async function setMilestone(
  db: Db,
  platform: LyvelyPlatform,
  input: {
    wid: string;
    oid: string | null;
    role: WorkspaceRole;
    content: ContentRow;
    mid: string | null;
  }
): Promise<Result<void, SetMilestoneFailure>> {
  if (input.content.type === MilestoneType.type) return fail('not_relatable');
  if (!input.mid) {
    await crudTransaction(db, platform, async (_tx, crud) => {
      await crud.delete(milestoneRelations, eq(milestoneRelations.cid, input.content.id));
    });
    return ok(undefined);
  }

  const milestone = await findContent(db, input.wid, input.mid, MilestoneType.type);
  if (!milestone || !canSee(input.role, roleOfLevel(milestone.visibility))) {
    return fail('milestone_not_found');
  }

  await crudTransaction(db, platform, async (tx) => {
    const existed = (await findMilestoneOf(tx, input.content.id)) !== null;
    const [row] = await tx
      .insert(milestoneRelations)
      .values({ wid: input.wid, oid: input.oid, cid: input.content.id, mid: input.mid! })
      .onConflictDoUpdate({ target: milestoneRelations.cid, set: { mid: input.mid! } })
      .returning();
    if (row) {
      await platform.events.emit(
        tableEvent(milestoneRelations, existed ? 'updated' : 'created'),
        { db: tx, row },
        { sequential: true, throwOnError: true }
      );
    }
  });
  return ok(undefined);
}

/** The milestone content belongs to, if any. */
export async function findMilestoneOf(db: Db, cid: string): Promise<string | null> {
  const [relation] = await db
    .select({ mid: milestoneRelations.mid })
    .from(milestoneRelations)
    .where(eq(milestoneRelations.cid, cid))
    .limit(1);
  return relation?.mid ?? null;
}

/** Visible, unarchived content related to milestones of a workspace, optionally only to `mids`. */
export async function listRelatedContent(
  db: Db,
  query: { wid: string; role: WorkspaceRole; mids?: string[] }
): Promise<{ mid: string; content: ContentRow }[]> {
  return db
    .select({ mid: milestoneRelations.mid, content })
    .from(milestoneRelations)
    .innerJoin(content, eq(content.id, milestoneRelations.cid))
    .where(
      and(
        eq(milestoneRelations.wid, query.wid),
        query.mids ? inArray(milestoneRelations.mid, query.mids) : undefined,
        isNull(content.deletedAt),
        isNull(content.archivedAt),
        gte(content.visibility, roleLevel(query.role))
      )
    )
    .orderBy(content.id);
}
