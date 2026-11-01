import { computed, getCurrentScope, onScopeDispose, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue';
import { entitySubscriptionKey, type EntitySubscription, type LiveEntityTable } from '@lyvely-next/core/shared';
import { useLiveEntitiesStore } from '../stores/live-entities.store';
import type { LiveEntitiesSubscription } from '../entity-subscriptions';

/** Reactive filters resubscribe automatically; disposal releases only this consumer's reference. */
export function useLiveEntities<T extends LiveEntityTable>(options: MaybeRefOrGetter<EntitySubscription<T>>) {
  if (!getCurrentScope()) throw new Error('useLiveEntities must be called within a Vue effect scope');
  const store = useLiveEntitiesStore();
  const current = shallowRef<LiveEntitiesSubscription<T>>();
  let stopped = false;
  const stopWatch = watch(() => entitySubscriptionKey(toValue(options)), () => {
    const next = store.subscribe(toValue(options));
    current.value?.unsubscribe();
    current.value = next;
  }, { immediate: true });
  function unsubscribe() {
    if (stopped) return;
    stopped = true;
    stopWatch();
    current.value?.unsubscribe();
    current.value = undefined;
  }
  onScopeDispose(unsubscribe);
  return {
    entities: computed(() => current.value?.entities.value ?? []),
    ready: computed(() => current.value?.ready.value ?? false),
    error: computed(() => current.value?.error.value),
    unsubscribe,
  };
}
