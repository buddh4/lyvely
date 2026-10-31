import { ContentModel } from '@lyvely-next/legacy-interface';
import type { IComponentStackEntrySpec } from '@lyvely-next/ui';

export interface IContentDetailsHeadAdditionStackSpec<
  TContentType extends ContentModel = ContentModel,
> extends IComponentStackEntrySpec<{
    props: {
      content: TContentType;
    };
  }> {}
