import type { WorkspaceRole as ProfileRole } from '@lyvely/core/shared';
import type { LyvelyClient } from '@lyvely/core/client';
import { UserModel, UserStatus } from '../users';
import { UserRole } from '../permissions';
import {
  ProfileRelationDetailsModel,
  ProfileRelationInfo,
  ProfileRelationRole,
  ProfileRelationUserInfoModel,
  ProfileType,
  ProfileVisibilityLevel,
  ProfileWithRelationsModel,
  TagModel,
} from '../profiles';

type V2Client = LyvelyClient['core'];
export type V2Account = Awaited<ReturnType<V2Client['account']['get']>>;
export type V2Profile = Awaited<ReturnType<V2Client['workspaces']['get']>>;
export type V2Member = Awaited<ReturnType<V2Client['workspaces']['members']>>[number];

const DEFAULT_LOCALE = 'en-US';

/** Users who didn't choose a language or timezone get the browser's. */
export function toUserModel(user: V2Account): UserModel {
  const model = new UserModel({
    id: user.id,
    guid: user.id,
    username: user.displayName,
    email: user.email,
    status: UserStatus.Active,
    role: UserRole.User,
    locale: user.locale ?? (navigator.language || DEFAULT_LOCALE),
    timezone: user.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    settings: user.settings,
    avatar: user.avatar ?? undefined,
    emails: [],
    permissions: [],
    groups: [],
    createdAt: new Date(),
  } as any);
  grantedPermissions.set(model, user.globalPermissions);
  return model;
}

/** v1 profile visibility only distinguishes members from outsiders. */
function toVisibilityLevel(visibility: ProfileRole): ProfileVisibilityLevel {
  switch (visibility) {
    case 'organization':
      return ProfileVisibilityLevel.Organization;
    case 'follower':
      return ProfileVisibilityLevel.Follower;
    case 'user':
      return ProfileVisibilityLevel.User;
    case 'visitor':
      return ProfileVisibilityLevel.Visitor;
    default:
      return ProfileVisibilityLevel.Member;
  }
}

export function toRelationDetails(pid: string, member: V2Member): ProfileRelationDetailsModel {
  return new ProfileRelationDetailsModel({
    id: `${pid}:${member.uid}`,
    oid: undefined as any,
    pid,
    uid: member.uid,
    type: 'Membership',
    role: member.role,
    relationStatus: UserStatus.Active,
    userInfo: new ProfileRelationUserInfoModel({
      displayName: member.displayName,
      guid: member.uid,
    }),
  } as any);
}

export type V2Tag = Awaited<ReturnType<V2Client['tags']['list']>>[number];

export function toTagModel(tag: V2Tag): TagModel {
  return new TagModel({ ...tag, description: tag.description ?? undefined });
}

export function toProfileWithRelations(
  profile: V2Profile,
  members: V2Member[],
  tags: V2Tag[] = []
): ProfileWithRelationsModel {
  const model = new ProfileWithRelationsModel({
    id: profile.id,
    oid: undefined as any,
    guid: profile.id,
    name: profile.name,
    handle: profile.handle,
    description: '',
    score: profile.score,
    type: profile.type === 'group' ? ProfileType.Group : ProfileType.User,
    archived: false,
    hasOrg: false,
    visibility: toVisibilityLevel(profile.visibility),
    locale: DEFAULT_LOCALE,
    usage: [],
    settings: { calendar: profile.calendar },
    avatar: profile.avatar ?? undefined,
    // The server decides which features are enabled and which permissions the viewer has.
    enabledFeatures: profile.features,
    disabledFeatures: [],
    permissions: [],
    groups: [],
    tags: tags.map(toTagModel),
    role: profile.role as ProfileRelationRole,
    userRelations: members.map((member) => toRelationDetails(profile.id, member)),
    userOrganizationRelations: [],
    profileRelations: [],
  });
  grantedPermissions.set(model, profile.permissions);
  return model;
}

/** Permissions the server granted the viewer in a profile, or globally to a user, see `getGrantedPermissions`. */
const grantedPermissions = new WeakMap<object, string[]>();

/** The permission ids v2 granted, or `undefined` for profiles and users not loaded through the bridge. */
export function getGrantedPermissions(profile: object): string[] | undefined {
  return grantedPermissions.get(profile);
}

export function toRelationInfo(profile: V2Profile): ProfileRelationInfo {
  return new ProfileRelationInfo({
    id: profile.id,
    guid: profile.id,
    name: profile.name,
    score: profile.score,
    type: profile.type === 'group' ? ProfileType.Group : ProfileType.User,
    relations: [{ type: 'Membership', role: profile.role as ProfileRelationRole }],
  } as any);
}
