import { computed, toRaw } from 'vue';
import { getGrantedPermissions } from '@lyvely/legacy-interface';
import { useAuthStore } from '../../auth';

/**
 * Composable for reactive checks of global permissions, by what the server granted the signed-in user.
 * Visitors have none.
 *
 * @param permissions
 */
export const useGlobalPermissions = (...permissions: Array<string | { id: string }>) => {
  const ids = permissions.map((permission) => (typeof permission === 'string' ? permission : permission.id));
  const granted = computed(() => {
    const { user } = useAuthStore();
    return (user && getGrantedPermissions(toRaw(user))) ?? [];
  });

  return {
    isAllowed: computed(() => ids.some((id) => granted.value.includes(id))),
    isAllowedStrict: computed(() => ids.every((id) => granted.value.includes(id))),
  };
};
