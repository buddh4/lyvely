import { IStreamClient } from '../../streams';
import { Endpoint, profileApiPrefix } from '../../endpoints';
import type { ContentModel } from '@lyvely/core/shared';
import { ContentRequestFilter } from '../models';

export interface IContentStreamClient extends IStreamClient<ContentModel, ContentRequestFilter> {}

export type ContentStreamEndpoint = Endpoint<IContentStreamClient>;

export const API_CONTENT_STREAM = profileApiPrefix('stream');
