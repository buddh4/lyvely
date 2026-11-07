<script lang="ts" setup>
import { isMultiUserProfile, ProfileRelationInfo } from '@lyvely/legacy-interface';
import { storeToRefs } from 'pinia';
import { useWorkspaceStore } from '../../stores';
import { isWorkspaceRoute, workspaceIdRoute } from '../../routes';
import { isNavigationFailure, useRouter } from 'vue-router';
import WorkspaceAvatar from '../WorkspaceAvatar.vue';

defineProps<{
  relations: ProfileRelationInfo[];
}>();

const { workspace } = storeToRefs(useWorkspaceStore());
const router = useRouter();

async function setWorkspace(pid: string) {
  const currentRoute = router.currentRoute.value;
  const isWorkspaceView = isWorkspaceRoute(currentRoute);

  const viewName = isWorkspaceView
    ? currentRoute.meta.baseName || <string>currentRoute.name
    : undefined;

  const result = await router.push(workspaceIdRoute(pid, { viewName }));
  if (isNavigationFailure(result)) console.error(result);
}

function getWorkspaceIcon(relation: ProfileRelationInfo) {
  return isMultiUserProfile(relation.type) ? 'group' : 'private';
}
</script>
<template>
  <li v-if="relations.length">
    <ly-divided-list>
      <ly-list-item
        v-for="relation in relations"
        :key="relation.id"
        :active="workspace?.id === relation.id"
        @click="setWorkspace(relation.id)">
        <div class="flex items-center space-x-4">
          <div class="flex-shrink-0">
            <workspace-avatar :workspace="relation" />
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">
              {{ relation.name }}
            </p>
            <ly-dimmed
              class="text-xs"
              :text="{ plain: relation.description || '' }"
              :truncate="true" />
          </div>
          <div>
            <ly-icon :name="getWorkspaceIcon(relation)" />
          </div>
        </div>
      </ly-list-item>
    </ly-divided-list>
  </li>
</template>

<style scoped></style>
