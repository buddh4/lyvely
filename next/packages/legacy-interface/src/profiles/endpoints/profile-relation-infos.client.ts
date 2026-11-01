import { ProfileRelationInfos, ProfileRelationUserInfoModel } from '../models';
import { IProfileRelationInfosClient } from './profile-relation-infos.endpoint';
import { DocumentNotFoundException, IntegrityException } from '../../exceptions';
import { useSingleton } from '@lyvely-next/legacy-common';
import { v2 } from '../../bridge/v2.bridge';
import { toRelationInfo, type V2Member } from '../../bridge/v2.mappers';

/** Members per profile, loaded once per profile and shared by concurrent lookups. */
const membersCache = new Map<string, Promise<V2Member[]>>();

class ProfileRelationInfosClient implements IProfileRelationInfosClient {
  async getAllProfileRelationInfos(): Promise<ProfileRelationInfos> {
    const profiles = await v2().core.workspaces.mine();
    return new ProfileRelationInfos({ profiles: profiles.map(toRelationInfo) });
  }

  async getProfileRelationUserInfo(pid: string, uid: string): Promise<ProfileRelationUserInfoModel> {
    if (!uid) throw new IntegrityException();

    let members = membersCache.get(pid);
    if (!members) {
      members = v2().core.workspaces.members({ wid: pid });
      membersCache.set(pid, members);
      members.catch(() => membersCache.delete(pid));
    }

    const member = (await members).find((m) => m.uid === uid);
    if (!member) throw new DocumentNotFoundException();
    return new ProfileRelationUserInfoModel({ displayName: member.displayName, guid: member.uid });
  }
}

export const useProfileRelationInfosClient = useSingleton(() => new ProfileRelationInfosClient());
