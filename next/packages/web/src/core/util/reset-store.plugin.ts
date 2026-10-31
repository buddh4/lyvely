import { cloneDeep } from '@lyvely-next/legacy-common';
import { PiniaPluginContext } from 'pinia';

export function resetStore({ store }: PiniaPluginContext) {
  const initialState = cloneDeep(store.$state);
  store.$reset = () => store.$patch(<any>cloneDeep(initialState));
}
