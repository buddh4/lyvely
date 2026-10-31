import { App } from 'vue';
import type { LocaleMessageObject as LocaleMessage } from 'vue-i18n';
import { IFeature, IPermission } from '@lyvely-next/legacy-interface';
import { RouteRecordRaw } from 'vue-router';

export interface IModule {
  id: string;
  permissions?: IPermission<any>[] | (() => IPermission<any>[]);
  features?: IFeature[] | (() => IFeature[]);
  routes?: RouteRecordRaw[] | (() => RouteRecordRaw[]);
  init?: () => void;
  icon?: string;
  install?: (app: App) => void;
  dependencies?: Array<IModule>;
  i18n?: {
    base?: (locale: string) => Promise<LocaleMessage>;
  } & { [k: string]: (locale: string) => Promise<LocaleMessage> };
  options?: Record<string, any>;
}
