import { ContentModel, ContentRequestFilter } from '../models';
import { IContentStreamClient } from './content-stream.endpoint';
import { IStreamOptions, IStreamResponse, IStreamState } from '../../streams';
import { PropertiesOf, createBaseModelAndInit } from '@lyvely/legacy-common';
import { once } from 'lodash-es';
import { IProfileApiRequestOptions } from '../../endpoints';
import { resolvePid, v2 } from '../../bridge/v2.bridge';
import { getContentModelType } from '../registries';

export class ContentStreamClient implements IContentStreamClient {
  async loadEntry(
    id: string,
    _filter?: ContentRequestFilter,
    options?: IProfileApiRequestOptions
  ): Promise<ContentModel> {
    return this.createModel((await v2().core.content.get({ wid: resolvePid(options), cid: id })) as any);
  }

  async loadTail(
    state: IStreamState,
    options: IStreamOptions,
    filter?: ContentRequestFilter,
    requestOptions?: IProfileApiRequestOptions
  ): Promise<IStreamResponse<ContentModel>> {
    return this.load('tail', state, options, filter, requestOptions);
  }

  async loadHead(
    state: IStreamState,
    options: IStreamOptions,
    filter?: ContentRequestFilter,
    requestOptions?: IProfileApiRequestOptions
  ): Promise<IStreamResponse<ContentModel>> {
    return this.load('head', state, options, filter, requestOptions);
  }

  /** Tags, archived and deleted filters are not ported yet. */
  private async load(
    direction: 'tail' | 'head',
    state: IStreamState,
    options: IStreamOptions,
    filter?: ContentRequestFilter,
    requestOptions?: IProfileApiRequestOptions
  ): Promise<IStreamResponse<ContentModel>> {
    const page = await v2().core.content.stream({
      wid: resolvePid(requestOptions),
      parentId: filter?.parentId || undefined,
      direction,
      state: { ...state, headIds: state.headIds?.map(String), tailIds: state.tailIds?.map(String) },
      batchSize: options.batchSize,
    });
    return this.createModels(page as unknown as IStreamResponse<ContentModel>);
  }

  private createModels(response: IStreamResponse<ContentModel>) {
    response.models = response.models.map((model) => this.createModel(model));

    return response;
  }

  /** Creates the model class of the content's type from v2's wire shape, e.g. from a live update. */
  createModel(model: PropertiesOf<ContentModel>) {
    const ModelClass = this.getModelClass(model.type);
    return createBaseModelAndInit(ModelClass, model);
  }

  private getModelClass(type: string) {
    return getContentModelType(type) || ContentModel;
  }
}

export const useContentStreamClient = once(() => new ContentStreamClient());
