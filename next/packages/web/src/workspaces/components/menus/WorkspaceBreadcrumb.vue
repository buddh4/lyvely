<script lang="ts" setup>
import { useWorkspaceStore } from '../../stores/workspace.store';
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../../../auth/stores/auth.store';
import { ITranslation } from '../../../i18n';

const router = useRouter();
const workspace = computed(() => useWorkspaceStore().workspace);
const userName = computed(() => useAuthStore().user?.displayName);
const profileName = computed(() => workspace.value?.name);
const isWorkspaceRoute = computed(() => router.currentRoute.value.path.startsWith('/p/'));

const path = computed(() => {
  const currentRoute = router.currentRoute.value;
  const translations = (currentRoute.meta?.breadcrumb || []) as ITranslation[];
  const path = currentRoute.path.split('/').filter((p) => p?.length);
  const result: { path: string; name: string }[] = [];
  let curr = '';

  path.forEach((subPath, i) => {
    curr = curr + '/' + subPath;
    let subPathName = subPath;
    const inverseIndex = path.length - i;
    if (translations.length >= inverseIndex) {
      subPathName = translations.at(-inverseIndex)?.() || subPath;
    }

    if (!isWorkspaceRoute.value || i > 1) {
      // We ignore /p/:handle
      result.push({ path: curr, name: subPathName });
    }
  });
  return result;
});
</script>

<template>
  <div
    data-id="workspace-breadcrumb"
    class="hidden rounded-2xl border border-divide p-2 px-3 text-xs sm:inline-flex sm:flex-nowrap">
    <router-link v-if="isWorkspaceRoute" to="/" class="flex flex-nowrap gap-1 text-main">
      <span class="text-pop">@</span>
      <ly-truncate :text="profileName" max="15" class="whitespace-nowrap" />
    </router-link>
    <router-link v-else to="/account" class="text-main">
      <span class="text-pop">@</span>
      {{ userName }}
    </router-link>

    <template v-for="sub in path" :key="sub.path">
      <span class="mx-0.5">/</span>
      <router-link :to="sub.path" class="whitespace-nowrap text-main">
        <ly-truncate :text="sub.name" max="10" class="whitespace-nowrap" />
      </router-link>
    </template>
  </div>
</template>

<style scoped></style>
