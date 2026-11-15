import { computed } from 'vue';
import { useWorkspaceStore } from '../stores';
import { useAuthStore } from '../../auth';

/** How a user, by default the signed-in one, appears in the active workspace; `undefined` for non-members. */
export const useUserInfo = (uid?: string) =>
  computed(() => {
    const id = uid ?? useAuthStore().user?.id;
    return id ? useWorkspaceStore().getMemberUserInfo(id) : undefined;
  });
