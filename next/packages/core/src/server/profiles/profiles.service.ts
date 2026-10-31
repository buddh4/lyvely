import { and, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/database';
import type { LyvelyPlatform } from '../platform/platform';
import type { SessionUser } from '../rpc/context';
import { canSee, roleLevel, roleOfLevel, type MembershipRole, type ProfileRole } from '@/shared';
import { users } from '../users/users.tables';
import { memberships, profiles, type ProfileRow, type ProfileType } from './profiles.tables';

export interface ProfileAccess {
  profile: ProfileRow;
  role: ProfileRole;
}

/**
 * Loads a profile with the viewer's role in it.
 *
 * Returns `null` if the profile does not exist or the viewer may not see it, so callers can't tell the two apart.
 */
export async function getProfileAccess(
  db: Db,
  pid: string,
  user: SessionUser | null
): Promise<ProfileAccess | null> {
  const membershipJoin = user
    ? and(eq(memberships.pid, profiles.id), eq(memberships.uid, user.id))
    : sql`false`;

  const [row] = await db
    .select({ profile: profiles, membershipRole: memberships.role })
    .from(profiles)
    .leftJoin(memberships, membershipJoin)
    .where(eq(profiles.id, pid))
    .limit(1);

  if (!row) return null;

  const role: ProfileRole = row.membershipRole ?? (user ? 'user' : 'visitor');
  if (!canSee(role, roleOfLevel(row.profile.visibility))) return null;

  return { profile: row.profile, role };
}

export async function createProfile(
  db: Db,
  owner: SessionUser,
  data: { name: string; handle: string; type: ProfileType; visibility: ProfileRole }
): Promise<ProfileRow> {
  return db.transaction(async (tx) => {
    const [profile] = await tx
      .insert(profiles)
      .values({ ...data, visibility: roleLevel(data.visibility), ownerId: owner.id })
      .returning();
    if (!profile) throw new Error('Profile insert returned no row');

    await tx.insert(memberships).values({ pid: profile.id, uid: owner.id, role: 'owner' });
    return profile;
  });
}

export async function findProfileIdByHandle(db: Db, handle: string): Promise<string | undefined> {
  const [profile] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.handle, handle)).limit(1);
  return profile?.id;
}

export interface ProfileMember {
  uid: string;
  displayName: string;
  role: MembershipRole;
  memberSince: Date;
}

export async function listMembers(db: Db, pid: string): Promise<ProfileMember[]> {
  return db
    .select({
      uid: memberships.uid,
      displayName: users.displayName,
      role: memberships.role,
      memberSince: memberships.createdAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.uid))
    .where(eq(memberships.pid, pid))
    .orderBy(users.displayName);
}

export async function getMembershipRole(db: Db, pid: string, uid: string): Promise<MembershipRole | null> {
  const [membership] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.pid, pid), eq(memberships.uid, uid)))
    .limit(1);
  return membership?.role ?? null;
}

export async function setMembership(db: Db, pid: string, uid: string, role: MembershipRole) {
  await db
    .insert(memberships)
    .values({ pid, uid, role })
    .onConflictDoUpdate({ target: [memberships.pid, memberships.uid], set: { role } });
}

export async function listUserProfiles(db: Db, uid: string) {
  return db
    .select({ profile: profiles, role: memberships.role })
    .from(memberships)
    .innerJoin(profiles, eq(profiles.id, memberships.pid))
    .where(eq(memberships.uid, uid))
    .orderBy(profiles.name);
}

/** Sets one permission role or feature switch in a profile's settings, leaving the others as they are. */
export async function updateProfileSetting(
  db: Db,
  pid: string,
  setting: { permissions: { id: string; value: ProfileRole } } | { features: { id: string; value: boolean } }
) {
  const [key, { id, value }] = Object.entries(setting)[0] as [string, { id: string; value: unknown }];
  await db
    .update(profiles)
    .set({
      settings: sql`${profiles.settings} || jsonb_build_object(${key}::text,
        coalesce(${profiles.settings} -> ${key}::text, '{}'::jsonb) || jsonb_build_object(${id}::text, ${JSON.stringify(value)}::jsonb))`,
    })
    .where(eq(profiles.id, pid));
}

/** The profile as the viewer sees it, including what the web app needs for menus and buttons. */
export function toProfileModel(platform: LyvelyPlatform, profile: ProfileRow, role: ProfileRole) {
  return {
    id: profile.id,
    name: profile.name,
    handle: profile.handle,
    type: profile.type,
    visibility: roleOfLevel(profile.visibility),
    role,
    /** Ids of enabled features. */
    features: platform
      .listFeatures()
      .filter((feature) => platform.isFeatureEnabled(profile.settings, feature))
      .map((feature) => feature.id),
    /** Ids of permissions the viewer has. */
    permissions: platform
      .listPermissions()
      .filter((permission) => platform.hasPermission(profile.settings, role, permission))
      .map((permission) => permission.id),
  };
}
