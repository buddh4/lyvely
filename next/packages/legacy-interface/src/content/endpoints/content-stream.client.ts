import type { ContentModel } from '@lyvely/core/shared';
import { ContentRequestFilter } from '../models';
import { IContentStreamClient } from './content-stream.endpoint';
import { IStreamOptions, IStreamResponse, IStreamState } from '../../streams';
import { once } from 'lodash-es';
import { IProfileApiRequestOptions } from '../../endpoints';
import { resolvePid, v2 } from '../../bridge/v2.bridge';

export class ContentStreamClient implements IContentStreamClient {
  async loadEntry(
    id: string,
    _filter?: ContentRequestFilter,
    options?: IProfileApiRequestOptions
  ): Promise<ContentModel> {
    return v2().core.content.get({ wid: resolvePid(options), cid: id });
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

  /** The deleted filter is not ported yet. */
  private async load(
    direction: 'tail' | 'head',
    state: IStreamState,
    options: IStreamOptions,
    filter?: ContentRequestFilter,
    requestOptions?: IProfileApiRequestOptions
  ): Promise<IStreamResponse<ContentModel>> {
    return v2().core.content.stream({
      wid: resolvePid(requestOptions),
      parentId: filter?.parentId || undefined,
      tagIds: filter?.tagIds?.length ? filter.tagIds : undefined,
      archived: filter?.archived || undefined,
      direction,
      state: { ...state, headIds: state.headIds?.map(String), tailIds: state.tailIds?.map(String) },
      batchSize: options.batchSize,
    });
  }
}

export const useContentStreamClient = once(() => new ContentStreamClient());
