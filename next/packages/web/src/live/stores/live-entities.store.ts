import { defineStore } from 'pinia';
import { onScopeDispose, watch } from 'vue';
import { entitySubscriptionSchema } from '@lyvely-next/core/shared';
import { useAuthStore } from '../../auth/stores/auth.store';
import { useLiveStore } from './live.store';
import { createEntitySubscriptions } from '../entity-subscriptions';

export const useLiveEntitiesStore = defineStore('live-entities', () => {
  const live = useLiveStore();
  const auth = useAuthStore();
  const subscriptions = createEntitySubscriptions(async (input, signal) => {
    const parsed = entitySubscriptionSchema.safeParse(input);
    if (!parsed.success) throw Object.assign(parsed.error, { code: 'BAD_REQUEST' });
    return live.openEntitySubscription(parsed.data, signal);
  });
  watch(() => [auth.user?.id, auth.visitorId], () => subscriptions.reset(), { flush: 'sync' });
  onScopeDispose(subscriptions.dispose);
  return { subscribe: subscriptions.subscribe };
});
