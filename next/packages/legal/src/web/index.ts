import { registerComponentStackEntry } from '@lyvely/ui';
import {
  STACK_ACCOUNT_DRAWER_FOOTER,
  STACK_CENTERED_LAYOUT_LINKS,
  type IModule,
} from '@lyvely/web';
import { LEGAL_MODULE_ID } from '../shared';

/** Shows the legal links under the account drawer and the login and sign-up pages. */
export const legalModule = (): IModule => ({
  id: LEGAL_MODULE_ID,
  init: () => {
    for (const stack of [STACK_ACCOUNT_DRAWER_FOOTER, STACK_CENTERED_LAYOUT_LINKS]) {
      registerComponentStackEntry(stack, {
        id: 'legal-links',
        component: () => import('./components/LegalLinks.vue'),
      });
    }
  },
});
