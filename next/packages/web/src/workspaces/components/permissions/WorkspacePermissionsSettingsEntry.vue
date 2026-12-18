<script setup lang="ts">
import { t } from '../../../i18n';
import { computed } from 'vue';
import {
  useWorkspacePermissionsStore,
  type PermissionSetting,
} from '../../stores/workspace-permissions.store';

interface IProps {
  permission: PermissionSetting;
  /** The member groups of the workspace, which the permission can be granted to. */
  groups: ReadonlyArray<{ id: string; name: string }>;
}

const props = defineProps<IProps>();

defineEmits(['toggle', 'select-module-id']);

const activeRole = computed({
  get: () => props.permission.role,
  set: (role: PermissionSetting['role']) =>
    useWorkspacePermissionsStore().setRole(props.permission, role),
});

const options = computed(() =>
  props.permission.roles.map((role) => ({
    label: `workspaces.settings.permissions.roles.${role}`,
    value: role,
  }))
);

const permissionsStore = useWorkspacePermissionsStore();

const padding = 'py-1 md:py-4';
</script>

<template>
  <tr :class="'border-b border-divide last:border-0'">
    <th scope="row" class="w-auto">
      <div :class="['border-divide', padding]">
        <div class="flex items-center">
          {{ permission.name ? t(permission.name) : permission.id }}
        </div>
        <ly-dimmed v-if="permission.description" class="text-xs" :text="permission.description" />
        <div v-if="groups.length" class="mt-1 flex flex-wrap gap-1" data-id="permission-groups">
          <button
            v-for="group in groups"
            :key="group.id"
            type="button"
            :aria-pressed="permission.groupIds.includes(group.id)"
            :class="[
              'rounded-full border px-2 text-xs',
              permission.groupIds.includes(group.id)
                ? 'border-primary bg-primary text-white'
                : 'border-divide',
            ]"
            :title="t('workspaces.groups.grant')"
            @click="permissionsStore.toggleGroup(permission, group.id)">
            {{ group.name }}
          </button>
        </div>
      </div>
    </th>
    <td :class="['hidden w-auto whitespace-nowrap md:table-cell', padding]">
      <ly-badge
        class="bg-secondary dark:text-inverted"
        :text="{ plain: permission.moduleId }"
        @click="$emit('select-module-id', permission.moduleId)" />
    </td>
    <td :class="['w-auto whitespace-nowrap', padding]">
      <div class="flex items-center">
        <ly-select v-model="activeRole" input-class="text-xs md:text-sm" :options="options" />
      </div>
    </td>
  </tr>
</template>

<style scoped></style>
