import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/database';
import type { LyvelyPlatform } from '../platform/platform';
import type { SessionUser } from '../rpc/context';
import { WORKSPACE_ROLES, canSee, isGrantable, roleLevel, roleOfLevel, type MembershipRole, type WorkspaceRole } from '@/shared';
import { users } from '../users/users.tables';
import { toAvatarModel } from '../avatars/avatars.service';
import { memberships, workspaces, type WorkspaceRow, type WorkspaceType } from './workspaces.tables';

export interface WorkspaceAccess {
  workspace: WorkspaceRow;
  role: WorkspaceRole;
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
  const membershipJoin = user
    ? and(eq(memberships.wid, workspaces.id), eq(memberships.uid, user.id))
    : sql`false`;

  const [row] = await db
    .select({ workspace: workspaces, membershipRole: memberships.role })
    .from(workspaces)
    .leftJoin(memberships, membershipJoin)
    .where(eq(workspaces.id, wid))
    .limit(1);

  if (!row) return null;

  const role: WorkspaceRole = row.membershipRole ?? (user ? 'user' : 'visitor');
  if (!canSee(role, roleOfLevel(row.workspace.visibility))) return null;
  if (role === 'visitor' && !(visitors.enabled && (visitors.handles?.includes(row.workspace.handle) ?? true))) {
    return null;
  }

  return { workspace: row.workspace, role };
}

export async function createWorkspace(
  db: Db,
  owner: SessionUser,
  data: { name: string; handle: string; type: WorkspaceType; visibility: WorkspaceRole }
): Promise<WorkspaceRow> {
  return db.transaction(async (tx) => {
    const [workspace] = await tx
      .insert(workspaces)
      .values({ ...data, visibility: roleLevel(data.visibility), ownerId: owner.id })
      .returning();
    if (!workspace) throw new Error('Workspace insert returned no row');

    await tx.insert(memberships).values({ wid: workspace.id, uid: owner.id, role: 'owner' });
    return workspace;
  });
}

export async function findWorkspaceIdByHandle(db: Db, handle: string): Promise<string | undefined> {
  const [workspace] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.handle, handle)).limit(1);
  return workspace?.id;
}

export interface WorkspaceMember {
  uid: string;
  displayName: string;
  role: MembershipRole;
  memberSince: Date;
}

export async function listMembers(db: Db, wid: string): Promise<WorkspaceMember[]> {
  return db
    .select({
      uid: memberships.uid,
      displayName: users.displayName,
      role: memberships.role,
      memberSince: memberships.createdAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.uid))
    .where(eq(memberships.wid, wid))
    .orderBy(users.displayName);
}

export async function getMembershipRole(db: Db, wid: string, uid: string): Promise<MembershipRole | null> {
  const [membership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.wid, wid), eq(memberships.uid, uid)))
    .limit(1);
  return membership?.role ?? null;
}

export async function setMembership(db: Db, wid: string, uid: string, role: MembershipRole) {
  await db
    .insert(memberships)
    .values({ wid, uid, role })
    .onConflictDoUpdate({ target: [memberships.wid, memberships.uid], set: { role } });
}

/** The user's role in each workspace they are a member of. */
export async function listMembershipRoles(db: Db, uid: string): Promise<Map<string, MembershipRole>> {
  const rows = await db.select({ wid: memberships.wid, role: memberships.role }).from(memberships).where(eq(memberships.uid, uid));
  return new Map(rows.map((row) => [row.wid, row.role]));
}

export async function listUserWorkspaces(db: Db, uid: string) {
  return db
    .select({ workspace: workspaces, role: memberships.role })
    .from(memberships)
    .innerJoin(workspaces, eq(workspaces.id, memberships.wid))
    .where(eq(memberships.uid, uid))
    .orderBy(workspaces.name);
}

/** Sets one permission role or feature switch in a workspace's settings, leaving the others as they are. */
export async function updateWorkspaceSetting(
  db: Db,
  wid: string,
  setting:
    | { permissions: { id: string; value: WorkspaceRole } }
    | { features: { id: string; value: boolean } }
    | { calendar: { id: string; value: number } }
) {
  const [key, { id, value }] = Object.entries(setting)[0] as [string, { id: string; value: unknown }];
  await db
    .update(workspaces)
    .set({
      settings: sql`${workspaces.settings} || jsonb_build_object(${key}::text,
        coalesce(${workspaces.settings} -> ${key}::text, '{}'::jsonb) || jsonb_build_object(${id}::text, ${JSON.stringify(value)}::jsonb))`,
    })
    .where(eq(workspaces.id, wid));
}

/** The workspace as the viewer sees it, including what the web app needs for menus and buttons. */
/** What the settings screens show: every configurable permission and feature with its state in a workspace. */
export function toWorkspaceSettings(platform: LyvelyPlatform, workspace: WorkspaceRow) {
  const { settings } = workspace;
  return {
    permissions: platform.listPermissions().map((permission) => ({
      id: permission.id,
      moduleId: permission.moduleId,
      name: permission.name,
      description: permission.description,
      role: platform.permissionRole(settings, permission),
      /** Roles the permission can be granted to. */
      roles: WORKSPACE_ROLES.filter((role) => isGrantable(permission, role)),
    })),
    features: platform
      .listFeatures()
      .filter((feature) => feature.configurable !== false)
      .map((feature) => ({
        id: feature.id,
        moduleId: feature.moduleId,
        title: feature.title,
        description: feature.description,
        dependencies: feature.dependencies ?? [],
        enabled: settings.features?.[feature.id] ?? feature.enabledByDefault,
      })),
  };
}

export function toWorkspaceModel(platform: LyvelyPlatform, workspace: WorkspaceRow, role: WorkspaceRole) {
  return {
    id: workspace.id,
    name: workspace.name,
    handle: workspace.handle,
    type: workspace.type,
    visibility: roleOfLevel(workspace.visibility),
    role,
    /** Sum of the points earned in the workspace. */
    score: workspace.score,
    /** Ids of enabled features. */
    features: platform
      .listFeatures()
      .filter((feature) => platform.isFeatureEnabled(workspace.settings, feature))
      .map((feature) => feature.id),
    /** Ids of permissions the viewer has. */
    permissions: platform
      .listPermissions()
      .filter((permission) => platform.hasPermission(workspace.settings, role, permission))
      .map((permission) => permission.id),
    /** Calendar rules of the workspace, which override those of the locale. */
    calendar: workspace.settings.calendar ?? {},
    avatar: toAvatarModel(workspace.id, workspace.avatarUpdatedAt),
  };
}
