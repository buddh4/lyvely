<script lang="ts" setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { canWriteContent, t, useLiveStore, useWorkspaceFeatures } from '@lyvely/web';
import type { ContentModel } from '@lyvely/core/shared';
import { LyDropdown, LyIcon, LyLoader } from '@lyvely/ui';
import {
  MILESTONES_MODULE_ID,
  MilestonesFeature,
  MilestoneType,
  type MilestoneModel,
  type MilestoneRelationChangedEvent,
} from '../../shared';
import { useMilestonesClient } from '../milestones.store';
import MilestoneChooser from './MilestoneChooser.vue';

interface IProps {
  content: ContentModel;
}

const props = defineProps<IProps>();
const client = useMilestonesClient();
const milestone = ref<MilestoneModel | null>(null);
const isLoaded = ref(false);

const { isEnabled } = useWorkspaceFeatures(MilestonesFeature.id);
const show = computed(() => props.content.type !== MilestoneType.type && isEnabled.value);
const editable = computed(() => canWriteContent(props.content));
const title = computed(() => milestone.value?.content.title ?? t('common.none'));

async function load() {
  if (!show.value) return;
  isLoaded.value = false;
  try {
    const { wid, id: cid } = props.content;
    const { mid } = await client.milestoneOf({ wid, cid });
    milestone.value = mid ? await client.get({ wid, cid: mid }) : null;
  } finally {
    isLoaded.value = true;
  }
}

function onRelationChanged(event: MilestoneRelationChangedEvent) {
  if (event.cid === props.content.id) void load();
}

watch(() => props.content.id, load);
onMounted(() => {
  void load();
  useLiveStore().on<any>(MILESTONES_MODULE_ID, 'relationChanged', onRelationChanged);
});
onUnmounted(() =>
  useLiveStore().off<any>(MILESTONES_MODULE_ID, 'relationChanged', onRelationChanged)
);
</script>

<template>
  <ly-dropdown v-if="show">
    <template #trigger="{ toggle }">
      <button
        type="button"
        :disabled="!editable"
        :class="[
          'relative flex items-center gap-1 rounded border border-divide px-1.5 py-1 text-xs',
          { 'cursor-pointer': editable },
        ]"
        @click="editable && toggle()">
        <span>{{ t('milestones.name') }}: </span>
        <span v-if="isLoaded" class="font-bold">{{ title }}</span>
        <ly-loader v-else size="1em" />
        <ly-icon v-if="isLoaded && editable" name="caret-down" />
      </button>
    </template>
    <template #default>
      <milestone-chooser
        :content="content"
        :mid="milestone?.id ?? null"
        @select="(m) => (milestone = m)" />
    </template>
  </ly-dropdown>
</template>
