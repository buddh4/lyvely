<script lang="ts" setup>
import type { ContentModel } from '@lyvely/core/shared';
import { useWorkspaceMenu } from '@/workspaces';
import { MENU_CONTENT_DROPDOWN } from '../content.constants';
import { ref, watch } from 'vue';

export interface IProps {
  content: ContentModel;
}

const props = withDefaults(defineProps<IProps>(), {});

let { enabledMenuEntries } = useWorkspaceMenu(MENU_CONTENT_DROPDOWN, props.content);

watch(
  () => props.content,
  () => {
    enabledMenuEntries = useWorkspaceMenu(MENU_CONTENT_DROPDOWN, props.content).enabledMenuEntries;
  }
);
</script>

<template>
  <ly-dropdown
    v-if="enabledMenuEntries.length"
    button-class="item-menu-button"
    :data-id="'menu-' + content.id">
    <ly-dropdown-link
      v-for="menuEntry in enabledMenuEntries"
      :key="menuEntry.id"
      :data-id="menuEntry.id"
      :icon="menuEntry.icon"
      :label="menuEntry.text"
      :route="menuEntry.to"
      @click="menuEntry?.click" />
    <slot></slot>
  </ly-dropdown>
</template>

<style scoped>
.item-menu-button .icon {
  stroke-width: 0;
  stroke: currentColor;
  fill: currentColor;
  opacity: 0.5;
}
</style>
