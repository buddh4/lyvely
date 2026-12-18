import { IProfilesClient } from './profiles.endpoint';
import { CreateProfileModel, UpdateProfileModel, ProfileWithRelationsModel } from '../models';
import { once } from 'lodash-es';
import { SettingsUpdateResponse } from '../../settings';
import { AvatarModel } from '../../avatars';
import { CalendarPreferences } from '../../common';
import { notPorted, resolvePid, v2 } from '../../bridge/v2.bridge';
import { toProfileWithRelations, type V2Profile } from '../../bridge/v2.mappers';
import { DocumentNotFoundException } from '../../exceptions';

async function withMembers(profile: V2Profile): Promise<ProfileWithRelationsModel> {
  const [members, tags] = await Promise.all([
    v2().core.workspaces.members({ wid: profile.id }),
    v2().core.tags.list({ wid: profile.id }),
  ]);
  return toProfileWithRelations(profile, members, tags);
}

class ProfilesClient implements IProfilesClient {
  async create(model: CreateProfileModel): Promise<ProfileWithRelationsModel> {
    const handle = `${model.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 30)}-${Date.now().toString(36)}`;
    return withMembers(await v2().core.workspaces.create({ name: model.name, handle }));
  }

  async update(_id: string, _model: UpdateProfileModel): Promise<ProfileWithRelationsModel> {
    return notPorted('Profile settings');
  }

  async archive(): Promise<void> {
    return notPorted('Profile archiving');
  }

  async restore(): Promise<void> {
    return notPorted('Profile archiving');
  }

  async getProfileByHandle(handle: string): Promise<ProfileWithRelationsModel> {
    return withMembers(await v2().core.workspaces.byHandle({ handle }));
  }

  async getProfileById(id: string): Promise<ProfileWithRelationsModel> {
    return withMembers(await v2().core.workspaces.get({ wid: id }));
  }

  /** The user's private profile, else the first profile they are a member of. */
  async getDefaultProfile(): Promise<ProfileWithRelationsModel> {
    const profiles = await v2().core.workspaces.mine();
    const profile = profiles.find((p) => p.type === 'user') ?? profiles[0];
    if (!profile) throw new DocumentNotFoundException();
    return withMembers(profile);
  }

  async updateAvatar(formData: FormData) {
    const avatar = await v2().core.workspaces.setAvatar({
      wid: resolvePid(),
      file: formData.get('file') as File,
    });
    return new AvatarModel(avatar);
  }

  async setCalendarPreferences({
    weekStart,
    yearStart,
  }: CalendarPreferences): Promise<SettingsUpdateResponse> {
    const calendar = await v2().core.workspaces.setCalendarPreferences({
      wid: resolvePid(),
      weekStart,
      yearStart,
    });
    return new SettingsUpdateResponse({ settings: { calendar } });
  }
}

export const useProfilesClient = once(() => new ProfilesClient());
