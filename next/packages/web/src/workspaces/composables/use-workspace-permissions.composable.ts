import { computed } from 'vue';
import { useWorkspacePermissionsStore } from '../stores';

/**
 * Composable for reactive permission access checks, by what the server granted the viewer in the workspace.
 *
 * @param permissions
 */
export const useWorkspacePermissions = (...permissions: Array<string | { id: string }>) => {
  const ids = permissions.map((permission) =>
    typeof permission === 'string' ? permission : permission.id
  );
  const store = useWorkspacePermissionsStore();

  return {
    isAllowed: computed(() => ids.some(store.isGranted)),
    isAllowedStrict: computed(() => ids.every(store.isGranted)),
  };
};
