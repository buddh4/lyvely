import { computed } from 'vue';
import { useAuthStore } from '../../auth';

/**
 * Composable for reactive checks of global permissions, by what the server granted the signed-in user.
 * Visitors have none.
 *
 * @param permissions
 */
export const useGlobalPermissions = (...permissions: Array<string | { id: string }>) => {
  const ids = permissions.map((permission) => (typeof permission === 'string' ? permission : permission.id));
  const granted = computed(() => useAuthStore().user?.globalPermissions ?? []);

  return {
    isAllowed: computed(() => ids.some((id) => granted.value.includes(id))),
    isAllowedStrict: computed(() => ids.every((id) => granted.value.includes(id))),
  };
};
