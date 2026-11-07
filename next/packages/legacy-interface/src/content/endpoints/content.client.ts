import { once } from 'lodash-es';
import { IContentClient } from './content.endpoint';
import repository from './content.repository';
import { resolvePid, v2 } from '../../bridge/v2.bridge';
import { IProfileApiRequestOptions, unwrapResponse } from '../../endpoints';
import { ContentModel, ContentSearchResult, UpdateTaskListItemModel } from '../models';
import { getContentModelType } from '../registries';
import type { PropertiesOf } from '@lyvely/legacy-common';
import type { IContentInfoResult, IContentSearchQuery } from '../interfaces';

export class ContentClient implements IContentClient {
  async search(
    filter: IContentSearchQuery,
    options?: IProfileApiRequestOptions
  ): Promise<ContentSearchResult> {
    const { result } = await unwrapResponse(repository.search(filter, options));
    return new ContentSearchResult({
      result: result.map((content: PropertiesOf<ContentModel>) => this.transformModel(content)),
    });
  }

  async getInfos(
    filter: IContentSearchQuery,
    options?: IProfileApiRequestOptions
  ): Promise<IContentInfoResult> {
    return unwrapResponse(repository.getInfos(filter, options));
  }

  async setMilestone(id: string, mid: string, options?: IProfileApiRequestOptions): Promise<void> {
    return unwrapResponse(repository.setMilestone(id, mid, options));
  }

  async unsetMilestone(id: string, options?: IProfileApiRequestOptions): Promise<void> {
    return unwrapResponse(repository.unssetMilestone(id, options));
  }

  async archive(cid: string, options?: IProfileApiRequestOptions): Promise<void> {
    await v2().core.content.archive({ wid: resolvePid(options), cid });
  }

  async restore(cid: string, options?: IProfileApiRequestOptions): Promise<void> {
    await v2().core.content.restore({ wid: resolvePid(options), cid });
  }

  async updateTaskListItem(
    cid: string,
    update: UpdateTaskListItemModel,
    options?: IProfileApiRequestOptions
  ): Promise<ContentModel> {
    const model = await unwrapResponse(repository.updateTaskListItem(cid, update, options));
    return this.transformModel(model);
  }

  private transformModel(model: PropertiesOf<ContentModel>) {
    const ModelClass = this.getModelClass(model.type);
    return new ModelClass(model);
  }

  private getModelClass(type: string) {
    return getContentModelType(type) || ContentModel;
  }
}

export const useContentClient = once(() => new ContentClient());
