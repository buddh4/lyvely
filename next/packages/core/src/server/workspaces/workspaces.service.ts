import { randomBytes } from 'node:crypto';
import { alias } from 'drizzle-orm/pg-core';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import type { Db } from '../db/database';
import { crudTransaction } from '../db/table-crud';
import type { LyvelyPlatform } from '../platform/platform';
import type { SessionUser } from '../rpc/context';
import {
  PERMISSION_ROLES,
  WorkspaceSettingsManagePermission,
  canSee,
  hasRole,
  isGrantable,
  isGrantedToGroups,
  roleLevel,
  roleOfLevel,
  type MembershipRole,
  type ContentRole,
  type WorkspacePermission,
  type WorkspaceRole,
} from '@/shared';
import { fail, ok, type Result } from '../common/result';
import { users } from '../users/users.tables';
import { toAvatarModel, type AvatarModel } from '../avatars/avatars.service';
import {
  follows,
  memberGroupMembers,
  memberships,
  workspaces,
  type WorkspaceRow,
  type WorkspaceType,
} from './workspaces.tables';

export interface WorkspaceAccess {
  workspace: WorkspaceRow;
  role: WorkspaceRole;
  /** Ids of the viewer's member groups in the workspace; empty for non-members. */
  groupIds: string[];
}

/**
 * Loads a workspace with the viewer's role in it.
 *
 * Returns `null` if the workspace does not exist or the viewer may not see it, so callers can't tell the two apart.
 */
/** Who may open public workspaces without signing in, see `config.visitors`. */
export interface VisitorAccess {
  enabled: boolean;
  handles?: string[];
}

export async function getWorkspaceAccess(
  db: Db,
  wid: string,
  user: SessionUser | null,
  visitors: VisitorAccess
): Promise<WorkspaceAccess | null> {
  const orgMemberships = alias(memberships, 'org_memberships');
  const uid = user?.id;
  const [row] = await db
    .select({
      workspace: workspaces,
      membershipRole: memberships.role,
      organizationMember: orgMemberships.id,
      follower: follows.id,
      groupIds: sql<
        string[]
      >`coalesce((select array_agg(${memberGroupMembers.groupId}) from ${memberGroupMembers}
        where ${memberGroupMembers.membershipId} = ${memberships.id}), '{}')`,
    })
    .from(workspaces)
    .leftJoin(
      memberships,
      uid ? and(eq(memberships.wid, workspaces.id), eq(memberships.uid, uid)) : sql`false`
    )
    .leftJoin(
      orgMemberships,
      uid
        ? and(
            eq(orgMemberships.wid, workspaces.oid),
            ne(workspaces.oid, workspaces.id),
            eq(orgMemberships.uid, uid)
          )
        : sql`false`
    )
    .leftJoin(follows, uid ? and(eq(follows.wid, workspaces.id), eq(follows.uid, uid)) : sql`false`)
    .where(eq(workspaces.id, wid))
    .limit(1);

  if (!row) return null;

  // A membership in the workspace counts first, then one in its organization, then a follow.
  const role: WorkspaceRole =
    row.membershipRole ??
    (row.organizationMember
      ? 'organization'
      : row.follower
        ? 'follower'
        : user
          ? 'user'
          : 'visitor');
  if (!canSee(role, roleOfLevel(row.workspace.visibility))) return null;
  if (
    role === 'visitor' &&
    !(visitors.enabled && (visitors.handles?.includes(row.workspace.handle) ?? true))
  ) {
    return null;
  }

  return { workspace: row.workspace, role, groupIds: row.groupIds };
}

/** A handle for a new workspace from its name, e.g. `book-club-k3x9q2`. The suffix keeps it unique. */
export function createHandle(name: string) {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 30) || 'workspace';
  return `${slug}-${randomBytes(4).readUInt32BE().toString(36)}`;
}

export async function createWorkspace(
  db: Db,
  platform: LyvelyPlatform,
  owner: SessionUser,
  data: {
    name: string;
    description?: string;
    handle: string;
    type: WorkspaceType;
    visibility: WorkspaceRole;
    /** The organization the workspace belongs to, for good. Callers check that it is one the owner may use. */
    oid?: string;
  }
): Promise<WorkspaceRow> {
  return crudTransaction(db, platform, async ({ crud }) => {
    const inserted = await crud.insert(workspaces, {
      ...data,
      visibility: roleLevel(data.visibility),
      ownerId: owner.id,
    });
    // An organization is its own tenant, so its rows carry its id like those of the workspaces belonging to it.
    const workspace =
      data.type === 'organization'
        ? (await crud.update(workspaces, inserted.id, { oid: inserted.id }))!
        : inserted;

    await crud.insert(memberships, { wid: workspace.id, uid: owner.id, role: 'owner' });
    return workspace;
  });
}

export async function findWorkspaceIdByHandle(db: Db, handle: string): Promise<string | undefined> {
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.handle, handle))
    .limit(1);
  return workspace?.id;
}

export interface WorkspaceMember {
  uid: string;
  displayName: string;
  description: string | null;
  avatar: AvatarModel | null;
  role: MembershipRole;
  memberSince: Date;
}

export async function listMembers(db: Db, wid: string): Promise<WorkspaceMember[]> {
  const rows = await db
    .select({
      uid: users.id,
      displayName: users.displayName,
      description: users.description,
      avatarAt: users.avatarUpdatedAt,
      role: memberships.role,
      memberSince: memberships.createdAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.uid))
    .where(eq(memberships.wid, wid));

  return rows
    .map(({ avatarAt, ...member }) => ({ ...member, avatar: toAvatarModel(member.uid, avatarAt) }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export async function getMembershipRole(
  db: Db,
  wid: string,
  uid: string
): Promise<MembershipRole | null> {
  const [membership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.wid, wid), eq(memberships.uid, uid)))
    .limit(1);
  return membership?.role ?? null;
}

export async function setMembership(
  db: Db,
  platform: LyvelyPlatform,
  wid: string,
  uid: string,
  role: MembershipRole
) {
  await crudTransaction(db, platform, async ({ crud }) => {
    await crud.upsert(memberships, {
      values: { wid, uid, role },
      onConflict: { target: [memberships.wid, memberships.uid] },
    });
  });
}

export type MemberChangeFailure = 'not_found' | 'self' | 'forbidden';

/**
 * Checks whether `actorRole` may change the membership of `uid`, optionally to `newRole`. Nobody may touch the owner,
 * make someone owner, or act on roles above their own; members change their own membership through `leave`.
 */
async function checkMemberChange(
  db: Db,
  wid: string,
  actor: { uid: string; role: WorkspaceRole },
  uid: string,
  newRole?: MembershipRole
): Promise<Result<void, MemberChangeFailure>> {
  if (uid === actor.uid) return fail('self');
  const current = await getMembershipRole(db, wid, uid);
  if (!current) return fail('not_found');
  if (current === 'owner' || newRole === 'owner') return fail('forbidden');
  if (!hasRole(actor.role, current) || (newRole && !hasRole(actor.role, newRole))) {
    return fail('forbidden');
  }
  return ok(undefined);
}

export async function changeMemberRole(
  db: Db,
  platform: LyvelyPlatform,
  wid: string,
  actor: { uid: string; role: WorkspaceRole },
  uid: string,
  role: MembershipRole
): Promise<Result<void, MemberChangeFailure>> {
  const check = await checkMemberChange(db, wid, actor, uid, role);
  if (check.ok) {
    await setMembership(db, platform, wid, uid, role);
  }
  return check;
}

export async function removeMember(
  db: Db,
  platform: LyvelyPlatform,
  wid: string,
  actor: { uid: string; role: WorkspaceRole },
  uid: string
): Promise<Result<void, MemberChangeFailure>> {
  const check = await checkMemberChange(db, wid, actor, uid);
  if (check.ok) {
    await crudTransaction(db, platform, async ({ crud }) => {
      await crud.delete(memberships, and(eq(memberships.wid, wid), eq(memberships.uid, uid)));
    });
  }
  return check;
}

/** Ends the user's own membership. The owner can't leave, as nobody would own the workspace anymore. */
export async function leaveWorkspace(
  db: Db,
  platform: LyvelyPlatform,
  wid: string,
  uid: string
): Promise<Result<void, 'not_member' | 'owner'>> {
  const role = await getMembershipRole(db, wid, uid);
  if (!role) return fail('not_member');
  if (role === 'owner') return fail('owner');
  await crudTransaction(db, platform, async ({ crud }) => {
    await crud.delete(memberships, and(eq(memberships.wid, wid), eq(memberships.uid, uid)));
  });
  return ok(undefined);
}

export async function updateWorkspace(
  db: Db,
  platform: LyvelyPlatform,
  wid: string,
  data: { name?: string; description?: string | null; visibility?: WorkspaceRole }
): Promise<WorkspaceRow> {
  const { visibility, ...rest } = data;
  const workspace = await crudTransaction(db, platform, ({ crud }) =>
    crud.update(workspaces, wid, {
      ...rest,
      ...(visibility ? { visibility: roleLevel(visibility) } : {}),
    })
  );
  if (!workspace) throw new Error(`Workspace ${wid} not found`);
  return workspace;
}

export async function setWorkspaceArchived(
  db: Db,
  platform: LyvelyPlatform,
  wid: string,
  archived: boolean
): Promise<WorkspaceRow> {
  const workspace = await crudTransaction(db, platform, ({ crud }) =>
    crud.update(workspaces, wid, { archivedAt: archived ? new Date() : null })
  );
  if (!workspace) throw new Error(`Workspace ${wid} not found`);
  return workspace;
}

/**
 * Whether a role has a permission in a workspace. Archived workspaces are read-only: only their settings can still
 * be managed, e.g. to restore them.
 */
export function hasWorkspacePermission(
  platform: LyvelyPlatform,
  workspace: WorkspaceRow,
  role: WorkspaceRole,
  permission: WorkspacePermission,
  groupIds: readonly string[]
): boolean {
  if (workspace.archivedAt && permission.id !== WorkspaceSettingsManagePermission.id) return false;
  return (
    platform.hasPermission(permission, role, workspace.settings) ||
    isGrantedToGroups(
      permission,
      role,
      workspace.settings.permissionGroups?.[permission.id],
      groupIds
    )
  );
}

/** The user's role in each workspace they are a member of. */
/** The user's role and member groups in each workspace they are a member of, by workspace id. */
export async function listMembershipAccess(
  db: Db,
  uid: string
): Promise<Map<string, { role: MembershipRole; groupIds: string[] }>> {
  const rows = await db
    .select({
      wid: memberships.wid,
      role: memberships.role,
      groupIds: sql<
        string[]
      >`coalesce((select array_agg(${memberGroupMembers.groupId}) from ${memberGroupMembers}
        where ${memberGroupMembers.membershipId} = ${memberships.id}), '{}')`,
    })
    .from(memberships)
    .where(eq(memberships.uid, uid));
  return new Map(rows.map(({ wid, role, groupIds }) => [wid, { role, groupIds }]));
}

export async function listUserWorkspaces(db: Db, uid: string) {
  return db
    .select({
      workspace: workspaces,
      role: memberships.role,
      groupIds: sql<
        string[]
      >`coalesce((select array_agg(${memberGroupMembers.groupId}) from ${memberGroupMembers}
        where ${memberGroupMembers.membershipId} = ${memberships.id}), '{}')`,
    })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.wid))
    .where(eq(memberships.uid, uid))
    .orderBy(workspaces.name);
}

/** Sets one permission role or feature switch in a workspace's settings, leaving the others as they are. */
export async function updateWorkspaceSetting(
  db: Db,
  platform: LyvelyPlatform,
  wid: string,
  setting:
    | { permissions: { id: string; value: ContentRole } }
    | { permissionGroups: { id: string; value: string[] } }
    | { features: { id: string; value: boolean } }
    | { calendar: { id: string; value: number } }
) {
  const [key, { id, value }] = Object.entries(setting)[0] as [
    string,
    { id: string; value: unknown },
  ];
  await crudTransaction(db, platform, async ({ crud }) => {
    await crud.update(workspaces, wid, {
      settings: sql`${workspaces.settings} || jsonb_build_object(${key}::text,
        coalesce(${workspaces.settings} -> ${key}::text, '{}'::jsonb) || jsonb_build_object(${id}::text, ${JSON.stringify(value)}::jsonb))`,
    });
  });
}

/** The workspace as the viewer sees it, including what the web app needs for menus and buttons. */
/** What the settings screens show: every configurable permission and feature with its state in a workspace. */
export function toWorkspaceSettings(platform: LyvelyPlatform, workspace: WorkspaceRow) {
  const { settings } = workspace;
  return {
    /** Workspace and content permissions; global permissions are configured by the server. */
    permissions: platform
      .listPermissions()
      .filter((permission) => permission.type !== 'global')
      .map((permission) => ({
        id: permission.id,
        moduleId: permission.moduleId,
        type: permission.type,
        name: permission.name,
        description: permission.description,
        role: platform.permissionRole(permission, settings),
        /** Member groups the permission is granted to besides the role. */
        groupIds: settings.permissionGroups?.[permission.id] ?? [],
        /** Roles the permission can be granted to. */
        roles: PERMISSION_ROLES[permission.type].filter((role) => isGrantable(permission, role)),
      })),
    /** Workspace features this workspace may switch, by the configuration and their definition. */
    features: platform
      .listFeatures('workspace')
      .filter((feature) => platform.isFeatureInstallable(feature, workspace.type))
      .map((feature) => ({
        id: feature.id,
        moduleId: feature.moduleId,
        title: feature.title,
        description: feature.description,
        dependencies: feature.dependencies ?? [],
        enabled: platform.featureState(feature, workspace),
      })),
  };
}

/** The workspace for a viewer with `role` and the member groups `groupIds`, which live sync leaves out. */
export function toWorkspaceModel(
  platform: LyvelyPlatform,
  workspace: WorkspaceRow,
  role: WorkspaceRole,
  groupIds: string[]
) {
  return {
    id: workspace.id,
    name: workspace.name,
    description: workspace.description,
    handle: workspace.handle,
    type: workspace.type,
    visibility: roleOfLevel(workspace.visibility),
    role,
    /** The organization the workspace belongs to, if any. */
    organizationId: workspace.oid && workspace.oid !== workspace.id ? workspace.oid : null,
    /** Sum of the points earned in the workspace. */
    score: workspace.score,
    /** Ids of the enabled features, including enabled global features. */
    features: platform
      .listFeatures()
      .filter((feature) => platform.isFeatureEnabled(feature, workspace))
      .map((feature) => feature.id),
    /** Ids of the workspace permissions the viewer has. */
    permissions: platform
      .listPermissions('workspace')
      .filter((permission) =>
        hasWorkspacePermission(platform, workspace, role, permission, groupIds)
      )
      .map((permission) => permission.id),
    /** Ids of the viewer's member groups in the workspace. */
    groupIds,
    /** Member groups that content permissions are granted to besides their role, by permission id. */
    contentPermissionGroups: Object.fromEntries(
      platform
        .listPermissions('content')
        .map((permission) => [
          permission.id,
          workspace.settings.permissionGroups?.[permission.id] ?? [],
        ])
    ),
    /** The least privileged content role granted each content permission, by id, see `contentRole`. */
    contentPermissions: Object.fromEntries(
      platform
        .listPermissions('content')
        .map((permission) => [
          permission.id,
          platform.permissionRole(permission, workspace.settings),
        ])
    ),
    /** Calendar rules of the workspace, which override those of the locale. */
    calendar: workspace.settings.calendar ?? {},
    avatar: toAvatarModel(workspace.id, workspace.avatarUpdatedAt),
    archived: !!workspace.archivedAt,
  };
}

/** The workspaces of an organization that the user can see, with their role in each. */
export async function listOrganizationWorkspaces(
  db: Db,
  oid: string,
  user: SessionUser | null,
  visitors: VisitorAccess
): Promise<WorkspaceAccess[]> {
  const rows = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.oid, oid), ne(workspaces.id, oid)))
    .orderBy(asc(workspaces.name));
  const access = await Promise.all(
    rows.map(({ id }) => getWorkspaceAccess(db, id, user, visitors))
  );
  return access.filter((entry): entry is WorkspaceAccess => !!entry);
}

/** Follows a workspace; following it again changes nothing. */
export async function followWorkspace(
  db: Db,
  platform: LyvelyPlatform,
  wid: string,
  uid: string
): Promise<void> {
  await crudTransaction(db, platform, async ({ crud }) => {
    await crud.insert(follows, { wid, uid }, { ignoreConflicts: true });
  });
}

export async function unfollowWorkspace(
  db: Db,
  platform: LyvelyPlatform,
  wid: string,
  uid: string
): Promise<void> {
  await crudTransaction(db, platform, async ({ crud }) => {
    await crud.delete(follows, and(eq(follows.wid, wid), eq(follows.uid, uid)));
  });
}

/** Followers of a workspace, in the order they followed it. */
export async function listFollowers(db: Db, wid: string) {
  const rows = await db
    .select({
      uid: follows.uid,
      displayName: users.displayName,
      avatarAt: users.avatarUpdatedAt,
      since: follows.createdAt,
    })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.uid))
    .where(eq(follows.wid, wid))
    .orderBy(asc(follows.createdAt));
  return rows.map(({ uid, displayName, avatarAt, since }) => ({
    uid,
    displayName,
    avatar: toAvatarModel(uid, avatarAt),
    followerSince: since,
  }));
}
