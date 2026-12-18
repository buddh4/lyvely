import { and, asc, eq, inArray, notInArray, sql, type SQL } from 'drizzle-orm';
import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import type { LyvelyPlatform } from '../platform/platform';
import { MemberGroupDeletedEvent } from './groups.events';
import {
  memberGroupMembers,
  memberGroups,
  memberships,
  workspaces,
  type MemberGroupRow,
} from './workspaces.tables';

/** A member group as clients see it, with the ids of its members' users. */
export interface MemberGroupModel {
  id: string;
  name: string;
  description: string | null;
  uids: string[];
}

/** The groups of a workspace with their members, by name. */
export async function listGroups(db: Db, wid: string): Promise<MemberGroupModel[]> {
  const groups = await db
    .select()
    .from(memberGroups)
    .where(eq(memberGroups.wid, wid))
    .orderBy(asc(memberGroups.name));
  if (!groups.length) return [];
  const members = await db
    .select({ groupId: memberGroupMembers.groupId, uid: memberGroupMembers.uid })
    .from(memberGroupMembers)
    .where(
      inArray(
        memberGroupMembers.groupId,
        groups.map((group) => group.id)
      )
    );
  const uidsByGroup = new Map<string, string[]>();
  for (const { groupId, uid } of members) {
    const uids = uidsByGroup.get(groupId);
    if (uids) {
      uids.push(uid);
    } else {
      uidsByGroup.set(groupId, [uid]);
    }
  }
  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    description: group.description,
    uids: uidsByGroup.get(group.id) ?? [],
  }));
}

export async function findGroup(
  db: Db,
  wid: string,
  id: string
): Promise<MemberGroupRow | undefined> {
  const [group] = await db
    .select()
    .from(memberGroups)
    .where(and(eq(memberGroups.wid, wid), eq(memberGroups.id, id)))
    .limit(1);
  return group;
}

/** Whether all `ids` are groups of the workspace. */
export async function areGroupsOf(db: Db, wid: string, ids: readonly string[]): Promise<boolean> {
  if (!ids.length) return true;
  const found = await db
    .select({ id: memberGroups.id })
    .from(memberGroups)
    .where(and(eq(memberGroups.wid, wid), inArray(memberGroups.id, [...new Set(ids)])));
  return found.length === new Set(ids).size;
}

/** The memberships of `uids` in a workspace, or `undefined` if any of them is not a member. */
async function findMemberships(
  db: Db,
  wid: string,
  uids: readonly string[]
): Promise<GroupMembership[] | undefined> {
  const unique = [...new Set(uids)];
  if (!unique.length) return [];
  const found = await db
    .select({ id: memberships.id, uid: memberships.uid })
    .from(memberships)
    .where(and(eq(memberships.wid, wid), inArray(memberships.uid, unique)));
  return found.length === unique.length ? found : undefined;
}

interface GroupMembership {
  id: string;
  uid: string;
}

/** Makes the group's members exactly `members`. */
async function replaceMembers(db: Db, group: MemberGroupRow, members: GroupMembership[]) {
  const membershipIds = members.map((member) => member.id);
  await db
    .delete(memberGroupMembers)
    .where(
      membershipIds.length
        ? and(
            eq(memberGroupMembers.groupId, group.id),
            notInArray(memberGroupMembers.membershipId, membershipIds)
          )
        : eq(memberGroupMembers.groupId, group.id)
    );
  if (!members.length) return;
  await db
    .insert(memberGroupMembers)
    .values(
      members.map((member) => ({
        groupId: group.id,
        membershipId: member.id,
        wid: group.wid,
        uid: member.uid,
        oid: group.oid,
      }))
    )
    .onConflictDoNothing();
}

type GroupFailure = 'name_taken' | 'not_member';

/** Drizzle wraps PostgreSQL errors. Translate only known constraints after the transaction rolls back. */
function groupWriteFailure(error: unknown) {
  const cause = (error instanceof Error ? (error.cause ?? error) : error) as {
    code?: string;
    constraint?: string;
  } | null;
  if (cause?.code === '23505' && cause.constraint === 'member_groups_wid_name_idx') {
    return fail('name_taken');
  }
  if (
    cause?.code === '23503' &&
    (cause.constraint === 'member_group_members_membership_id_memberships_id_fk' ||
      cause.constraint === 'member_group_members_uid_users_id_fk')
  ) {
    return fail('not_member');
  }
  throw error;
}

/** Creates a group with the given members, who must all be members of the workspace. */
export async function createGroup(
  db: Db,
  workspace: { id: string; oid: string | null },
  input: { name: string; description?: string | null; uids?: string[] }
): Promise<Result<MemberGroupRow, GroupFailure>> {
  return db
    .transaction(async (tx) => {
      const members = await findMemberships(tx, workspace.id, input.uids ?? []);
      if (!members) return fail('not_member');
      const [inserted] = await tx
        .insert(memberGroups)
        .values({
          wid: workspace.id,
          oid: workspace.oid,
          name: input.name,
          description: input.description ?? null,
        })
        .returning();
      await replaceMembers(tx, inserted!, members);
      return ok(inserted!);
    })
    .catch(groupWriteFailure);
}

/** Updates a group; given `uids` replace its members. */
export async function updateGroup(
  db: Db,
  wid: string,
  id: string,
  input: { name?: string; description?: string | null; uids?: string[] }
): Promise<Result<MemberGroupRow, GroupFailure | 'not_found'>> {
  const { uids, ...changes } = input;
  return db
    .transaction(async (tx) => {
      // Lock even for membership-only edits, which otherwise never write the group row.
      const [group] = await tx
        .select()
        .from(memberGroups)
        .where(and(eq(memberGroups.wid, wid), eq(memberGroups.id, id)))
        .for('update');
      if (!group) return fail('not_found');
      const members = uids && (await findMemberships(tx, wid, uids));
      if (uids && !members) return fail('not_member');
      const [row] = Object.keys(changes).length
        ? await tx.update(memberGroups).set(changes).where(eq(memberGroups.id, id)).returning()
        : [group];
      if (!row) return fail('not_found');
      if (members) {
        await replaceMembers(tx, row, members);
      }
      return ok(row);
    })
    .catch(groupWriteFailure);
}

/** A `{ permissionId: groupIds }` jsonb value without `groupId` in any of its lists. */
export function withoutGroup(grants: SQL, groupId: string): SQL {
  return sql`(select coalesce(jsonb_object_agg(e.key,
      (select coalesce(jsonb_agg(v), '[]'::jsonb) from jsonb_array_elements(e.value) v where v <> to_jsonb(${groupId}::text))
    ), '{}'::jsonb) from jsonb_each(${grants}) e)`;
}

/** Whether a `{ permissionId: groupIds }` jsonb value grants anything to `groupId`. */
export function grantsGroup(grants: SQL, groupId: string): SQL {
  return sql`exists (select 1 from jsonb_each(${grants}) e where e.value ? ${groupId}::text)`;
}

/**
 * Deletes a group and takes it out of the permission grants of its workspace. Other places storing group ids, such
 * as content, remove it on `MemberGroupDeletedEvent` in the same transaction.
 */
export async function deleteGroup(
  db: Db,
  platform: LyvelyPlatform,
  group: MemberGroupRow
): Promise<void> {
  const grants = sql`coalesce(${workspaces.settings} -> 'permissionGroups', '{}'::jsonb)`;
  await db.transaction(async (tx) => {
    await tx.delete(memberGroups).where(eq(memberGroups.id, group.id));
    await tx
      .update(workspaces)
      .set({
        settings: sql`jsonb_set(${workspaces.settings}, '{permissionGroups}', ${withoutGroup(grants, group.id)})`,
      })
      .where(and(eq(workspaces.id, group.wid), grantsGroup(grants, group.id)));
    await platform.events.emit(
      MemberGroupDeletedEvent,
      { db: tx, group },
      { sequential: true, throwOnError: true }
    );
  });
}
