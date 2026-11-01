import { CreateMessageModel, MessageModel, MessageUpdateResponse } from '../models';
import { IMessageClient } from './message.endpoint';
import { createBaseModelAndInit } from '@lyvely-next/legacy-common';
import { once } from 'lodash-es';
import { IProfileApiRequestOptions } from '../../endpoints';
import { resolvePid, v2Messages } from '../../bridge/v2.bridge';

function toResponse(model: unknown): MessageUpdateResponse {
  return new MessageUpdateResponse({ model: createBaseModelAndInit(MessageModel, model as any), tags: [] } as any);
}

export class MessageClient implements IMessageClient {
  async create(model: CreateMessageModel, options?: IProfileApiRequestOptions) {
    const created = await v2Messages().create({
      wid: resolvePid(options),
      parentId: model.parentId || undefined,
      data: { text: model.text },
    });
    return toResponse(created);
  }

  async update(id: string, model: Partial<CreateMessageModel>, options?: IProfileApiRequestOptions) {
    const updated = await v2Messages().update({ wid: resolvePid(options), cid: id, data: { text: model.text ?? '' } });
    return toResponse(updated);
  }
}

export const useMessageClient = once(() => new MessageClient());
