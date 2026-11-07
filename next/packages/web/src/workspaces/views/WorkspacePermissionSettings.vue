<script lang="ts" setup>
import WorkspacePermissionsSettingsEntry from '../components/permissions/WorkspacePermissionsSettingsEntry.vue';
import { LyListPage, LyListPageSection } from '@lyvely/ui';
import { useWorkspacePermissionsStore } from '../stores';
import { computed, onMounted, ref } from 'vue';
import { storeToRefs } from 'pinia';
import { t } from '../../i18n';

const permissionsStore = useWorkspacePermissionsStore();
const { permissions } = storeToRefs(permissionsStore);
onMounted(permissionsStore.load);

const search = ref('');
const filteredPermissions = computed(() => {
  const searchValue = search.value.toLowerCase();
  if (!searchValue.length) return permissions.value;
  return permissions.value.filter((p) =>
    [p.id, p.moduleId, p.name && t(p.name), p.description && t(p.description)].some((text) =>
      text?.toLowerCase().includes(searchValue)
    )
  );
});

const filterModuleId = (moduleId: string) => (search.value = moduleId);
</script>

<template>
  <ly-list-page title="workspaces.settings.permissions.headline" aria-label="tags.view.aria.title">
    <ly-list-page-section>
      <div class="flex items-center">
        <div class="relative my-1 inline-block w-full md:w-1/3">
          <input
            v-model="search"
            type="text"
            :placeholder="t('workspaces.settings.permissions.search')"
            class="search w-full rounded-r-3xl border-divide bg-main p-1 pl-2 text-sm focus:border-blue-300 focus:ring focus:ring-blue-200 focus:ring-opacity-50" />
          <ly-icon
            :name="!search.length ? 'search' : 'close'"
            class="absolute right-2.5 top-2 cursor-pointer text-dimmed"
            @click="search = ''" />
        </div>
      </div>
    </ly-list-page-section>
    <ly-list-page-section>
      <ly-responsive>
        <ly-table class="border-collapse">
          <template #body>
            <workspace-permissions-settings-entry
              v-for="permission in filteredPermissions"
              :key="permission.id"
              :permission="permission"
              @select-module-id="filterModuleId" />
          </template>
        </ly-table>
      </ly-responsive>
    </ly-list-page-section>
  </ly-list-page>
</template>

<style scoped></style>
