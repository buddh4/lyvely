<script lang="ts" setup>
import { useWorkspaceRelationInfosStore } from '../../stores/workspace-relation-infos.store';
import { storeToRefs } from 'pinia';
import { computed, ref } from 'vue';
import { useCreateWorkspaceStore } from '../../stores/create-workspace.store';
import {
  CreateGroupProfilePermission,
  CreateOrganizationProfilePermission,
  CreateUserProfilePermission,
  ProfileRelationInfo,
  ProfileType,
} from '@lyvely/legacy-interface';
import { t } from '../../../i18n';
import { useGlobalPermissions } from '../../../common/composables';
import WorkspaceRelationsChooserList from './WorkspaceRelationsChooserList.vue';

const workspaceRelationInfosStore = useWorkspaceRelationInfosStore();

const { statusError } = storeToRefs(workspaceRelationInfosStore);
const allWorkspaceRelations = ref(await workspaceRelationInfosStore.getRelations());

const filterArchived = ref(false);
const searchInput = ref<HTMLInputElement>();
const search = ref('');

function filterRelation(relation: ProfileRelationInfo) {
  if (filterArchived.value !== !!relation.archived) return false;
  if (search.value?.length) {
    const searchValue = search.value;
    return relation.name.includes(searchValue) || relation.description?.includes(searchValue);
  }
  return true;
}

const organizations = computed(() =>
  allWorkspaceRelations.value.profiles.filter(
    (r) => r.type === ProfileType.Organization && filterRelation(r)
  )
);

const workspaces = computed(() =>
  allWorkspaceRelations.value.profiles.filter(
    (r) => r.type !== ProfileType.Organization && filterRelation(r)
  )
);

const { show: showCreateWorkspace, isOrganization } = storeToRefs(useCreateWorkspaceStore());

const createOrganization = () => {
  isOrganization.value = true;
  showCreateWorkspace.value = true;
};

const { isAllowed: canCreateWorkspace } = useGlobalPermissions(
  CreateUserProfilePermission,
  CreateGroupProfilePermission
);

const { isAllowed: canCreateOrganization } = useGlobalPermissions(
  CreateOrganizationProfilePermission
);

// TODO: A user might have multiple relations with a single workspace...
// TODO: (permissions) "Can create organizations" policy
// TODO: (permissions) "Can create workspace" policy
</script>
<template>
  <ul v-if="statusError" data-id="workspace-relations" class="w-64 divide-y divide-divide md:w-96">
    <li class="px-4 py-3">
      <ly-alert type="danger" :text="statusError" />
    </li>
  </ul>
  <ul v-else data-id="workspace-relations" class="w-80 divide-y divide-divide md:w-96">
    <li class="prev-close px-4 pb-1">
      <div class="flex">
        <div>
          <ly-button @click="searchInput?.focus()">
            <ly-icon name="search" />
          </ly-button>
          <input
            ref="searchInput"
            v-model="search"
            type="text"
            class="plain focus-hidden border-none p-0 outline-0 ring-0 focus:ring-0 focus:ring-offset-0" />
        </div>
        <ly-button
          class="ml-auto"
          :title="t('workspaces.titles.show-archived')"
          :class="{ 'outline outline-gray-100': filterArchived }"
          @click="filterArchived = !filterArchived">
          <ly-icon name="archive" class="w-3.5" />
        </ly-button>
      </div>
    </li>
    <li v-if="canCreateOrganization || organizations.length" class="px-4 py-3">
      <div class="flex items-center">
        <span class="text-sm font-bold">
          {{ t('workspaces.labels.organizations') }}
        </span>
        <ly-add-button
          v-if="canCreateOrganization"
          data-id="btn-create-organization"
          class="ml-auto"
          @click="createOrganization" />
      </div>
    </li>

    <workspace-relations-chooser-list :relations="organizations" />

    <li class="px-4 py-3">
      <div class="flex items-center">
        <span class="text-sm font-bold">
          {{ t('workspaces.labels.workspaces') }}
        </span>
        <ly-add-button
          v-if="canCreateWorkspace"
          :title="t('workspaces.titles.add-orga')"
          data-id="btn-create-workspace"
          class="ml-auto"
          @click="showCreateWorkspace = true" />
      </div>
    </li>
    <workspace-relations-chooser-list :relations="workspaces" />
  </ul>
</template>

<style scoped></style>
