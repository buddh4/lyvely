import { and, asc, eq, inArray, notInArray } from 'drizzle-orm';
import { fail, ok, type Result } from '../common/result';
import type { Db } from '../db/database';
import { memberGroupMembers, memberGroups, memberships, type MemberGroupRow } from './workspaces.tables';

/** A member group as clients see it, with the ids of its members' users. */
export interface MemberGroupModel {
  id: string;
  name: string;
  description: string | null;
  uids: string[];
}

/** The groups of a workspace with their members, by name. */
export async function listGroups(db: Db, wid: string): Promise<MemberGroupModel[]> {
  const groups = await db.select().from(memberGroups).where(eq(memberGroups.wid, wid)).orderBy(asc(memberGroups.name));
  if (!groups.length) return [];
  const members = await db
    .select({ groupId: memberGroupMembers.groupId, uid: memberships.uid })
    .from(memberGroupMembers)
    .innerJoin(memberships, eq(memberships.id, memberGroupMembers.membershipId))
    .where(inArray(memberGroupMembers.groupId, groups.map((group) => group.id)));
  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    description: group.description,
    uids: members.filter((member) => member.groupId === group.id).map((member) => member.uid),
  }));
}

export async function findGroup(db: Db, wid: string, id: string): Promise<MemberGroupRow | undefined> {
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

async function isNameTaken(db: Db, wid: string, name: string, except?: string) {
  const [group] = await db
    .select({ id: memberGroups.id })
    .from(memberGroups)
    .where(and(eq(memberGroups.wid, wid), eq(memberGroups.name, name)))
    .limit(1);
  return !!group && group.id !== except;
}

/** The membership ids of `uids` in a workspace, or `undefined` if any of them is not a member. */
async function findMembershipIds(db: Db, wid: string, uids: readonly string[]): Promise<string[] | undefined> {
  const unique = [...new Set(uids)];
  if (!unique.length) return [];
  const found = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.wid, wid), inArray(memberships.uid, unique)));
  return found.length === unique.length ? found.map((membership) => membership.id) : undefined;
}

/** Makes the group's members exactly `membershipIds`. */
async function replaceMembers(db: Db, group: MemberGroupRow, membershipIds: string[]) {
  await db
    .delete(memberGroupMembers)
    .where(
      membershipIds.length
        ? and(eq(memberGroupMembers.groupId, group.id), notInArray(memberGroupMembers.membershipId, membershipIds))
        : eq(memberGroupMembers.groupId, group.id)
    );
  if (!membershipIds.length) return;
  await db
    .insert(memberGroupMembers)
    .values(membershipIds.map((membershipId) => ({ groupId: group.id, membershipId, oid: group.oid })))
    .onConflictDoNothing();
}

type GroupFailure = 'name_taken' | 'not_member';

/** Creates a group with the given members, who must all be members of the workspace. */
export async function createGroup(
  db: Db,
  workspace: { id: string; oid: string | null },
  input: { name: string; description?: string | null; uids?: string[] }
): Promise<Result<MemberGroupRow, GroupFailure>> {
  if (await isNameTaken(db, workspace.id, input.name)) return fail('name_taken');
  const membershipIds = await findMembershipIds(db, workspace.id, input.uids ?? []);
  if (!membershipIds) return fail('not_member');
  const group = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(memberGroups)
      .values({ wid: workspace.id, oid: workspace.oid, name: input.name, description: input.description ?? null })
      .returning();
    await replaceMembers(tx, inserted!, membershipIds);
    return inserted!;
  });
  return ok(group);
}

/** Updates a group; given `uids` replace its members. */
export async function updateGroup(
  db: Db,
  group: MemberGroupRow,
  input: { name?: string; description?: string | null; uids?: string[] }
): Promise<Result<MemberGroupRow, GroupFailure>> {
  const { uids, ...changes } = input;
  if (changes.name && (await isNameTaken(db, group.wid, changes.name, group.id))) return fail('name_taken');
  const membershipIds = uids && (await findMembershipIds(db, group.wid, uids));
  if (uids && !membershipIds) return fail('not_member');
  const updated = await db.transaction(async (tx) => {
    const [row] = Object.keys(changes).length
      ? await tx.update(memberGroups).set(changes).where(eq(memberGroups.id, group.id)).returning()
      : [group];
    if (membershipIds) await replaceMembers(tx, group, membershipIds);
    return row!;
  });
  return ok(updated);
}

/** Deletes a group. Permissions granted to it simply no longer match anyone. */
export async function deleteGroup(db: Db, group: MemberGroupRow): Promise<void> {
  await db.delete(memberGroups).where(eq(memberGroups.id, group.id));
}
