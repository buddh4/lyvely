import { defineStore } from 'pinia';
import { onScopeDispose, watch } from 'vue';
import { useAuthStore } from '../../auth/stores/auth.store';
import { useLiveStore } from './live.store';
import { createLiveSync } from '../live-sync';

/** The app's synced entities. Signed-in users' own user and workspaces are always synced. */
export const useLiveSyncStore = defineStore('live-sync', () => {
  const live = useLiveStore();
  const auth = useAuthStore();
  const sync = createLiveSync(live.syncTransport);
  watch(
    () => [auth.user?.id, auth.visitorId],
    () => sync.reset(),
    { flush: 'sync' }
  );
  onScopeDispose(sync.dispose);
  return {
    start: sync.start,
    subscribe: sync.subscribe,
    user: sync.user,
    workspaces: sync.workspaces,
  };
});
