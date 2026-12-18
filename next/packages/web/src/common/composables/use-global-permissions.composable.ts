import { computed } from 'vue';
import { useAuthStore } from '../../auth';
import { useAppConfigStore } from '../../app-config/app-config.store';

/**
 * Composable for reactive checks of global permissions, by what the server granted the signed-in user, or visitors
 * for users who are not signed in.
 *
 * @param permissions
 */
export const useGlobalPermissions = (...permissions: Array<string | { id: string }>) => {
  const ids = permissions.map((permission) =>
    typeof permission === 'string' ? permission : permission.id
  );
  const granted = computed(
    () =>
      useAuthStore().user?.globalPermissions ?? useAppConfigStore().get('visitorPermissions', [])
  );

  return {
    isAllowed: computed(() => ids.some((id) => granted.value.includes(id))),
    isAllowedStrict: computed(() => ids.every((id) => granted.value.includes(id))),
  };
};
