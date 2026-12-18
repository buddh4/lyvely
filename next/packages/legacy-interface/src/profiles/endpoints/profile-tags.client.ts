import { TagModel, UpdateTagModel, CreateTagModel } from '../models';
import { IProfileTagsClient } from './profile-tags.endpoint';
import { once } from 'lodash-es';
import { IEditModelClient } from '../../common';
import { resolvePid, v2 } from '../../bridge/v2.bridge';
import { toTagModel } from '../../bridge/v2.mappers';

/** Tags of the active workspace. v2 has no `includeOnFilter`. */
export class ProfileTagsClient
  implements IEditModelClient<UpdateTagModel, TagModel>, IProfileTagsClient
{
  async list(): Promise<TagModel[]> {
    return (await v2().core.tags.list({ wid: resolvePid() })).map(toTagModel);
  }

  async create({ name, color, description }: CreateTagModel): Promise<TagModel> {
    return toTagModel(await v2().core.tags.create({ wid: resolvePid(), name, color, description }));
  }

  async update(id: string, { name, color, description }: UpdateTagModel): Promise<TagModel> {
    return toTagModel(
      await v2().core.tags.update({ wid: resolvePid(), id, name, color, description })
    );
  }

  async archive(id: string) {
    await v2().core.tags.update({ wid: resolvePid(), id, archived: true });
    return true;
  }

  async restore(id: string) {
    await v2().core.tags.update({ wid: resolvePid(), id, archived: false });
    return true;
  }
}

export const useProfileTagsClient = once(() => new ProfileTagsClient());
