import {
  IConfirmOptions,
  LyConfirmModal,
  registerComponentStackEntry,
  removeComponentStackEntry,
} from '@lyvely-next/ui';
import { uniqueId } from '@lyvely-next/legacy-common';
import { STACK_MAIN } from '../ui.constants';
import { ref } from 'vue';

export const useConfirm = (action: () => any, options: IConfirmOptions) => {
  const id = uniqueId('confirm');
  const modelValue = ref(true);
  registerComponentStackEntry(STACK_MAIN, {
    id,
    component: LyConfirmModal,
    props: { modelValue, options },
    on: {
      confirm: () => {
        removeComponentStackEntry(STACK_MAIN, id);
        action();
      },
      cancel: () => {
        removeComponentStackEntry(STACK_MAIN, id);
      },
    },
  });
};
