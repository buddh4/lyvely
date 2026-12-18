<script lang="ts" setup>
import { computed, reactive, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { t, useWorkspaceStore } from '@lyvely/web';
import { LyButton, LyColorPicker, LyIcon, LySelect, type ISelectOptions } from '@lyvely/ui';
import type { ChartSeriesInput } from '../../shared';
import { getChartSeriesType, getChartSeriesTypes } from '../chart-series.registry';

const series = defineModel<ChartSeriesInput[] | undefined>({ required: true });

const workspaceStore = useWorkspaceStore();
const { workspace } = storeToRefs(workspaceStore);

const typeOptions = computed(() =>
  getChartSeriesTypes().map(({ type, label }) => ({ value: type, label }))
);
const chartTypeOptions = [
  { value: 'line', label: 'analytics.series.line' },
  { value: 'bar', label: 'analytics.series.bar' },
];

const draft = reactive({
  type: typeOptions.value[0]?.value ?? '',
  name: '',
  chartType: 'line' as 'line' | 'bar',
  color: '#3b82f6',
  cid: '',
  tagIds: [] as string[],
  uids: [] as string[],
});
const draftType = computed(() => getChartSeriesType(draft.type));
const contentOptions = ref<ISelectOptions>([]);

const tags = computed(() => workspaceStore.getTags().filter((tag) => !tag.archived));
const members = computed(() =>
  (workspace.value?.members ?? []).map((member) => ({ uid: member.uid, name: member.displayName }))
);

watch(
  () => draft.type,
  async () => {
    draft.cid = '';
    contentOptions.value = [];
    const load = draftType.value?.contentOptions;
    if (load && workspace.value) contentOptions.value = await load(workspace.value.id);
    draft.cid = (contentOptions.value[0]?.value as string | undefined) ?? '';
  },
  { immediate: true }
);

const canAdd = computed(
  () => !!draftType.value && !!draft.name.trim() && (!draftType.value.contentOptions || !!draft.cid)
);

function toggle(list: string[], id: string) {
  const index = list.indexOf(id);
  if (index < 0) list.push(id);
  else list.splice(index, 1);
}

function addSeries() {
  if (!canAdd.value) return;
  const type = draftType.value!;
  series.value = [
    ...(series.value ?? []),
    {
      id: crypto.randomUUID().slice(0, 8),
      type: draft.type,
      name: draft.name.trim(),
      chartType: draft.chartType,
      // Series split per member take colors from the chart.
      color: type.members ? undefined : draft.color,
      cid: type.contentOptions ? draft.cid : undefined,
      tagIds: type.tags && draft.tagIds.length ? [...draft.tagIds] : undefined,
      uids: type.members && draft.uids.length ? [...draft.uids] : undefined,
    },
  ];
  draft.name = '';
}

function removeSeries(id: string) {
  series.value = (series.value ?? []).filter((s) => s.id !== id);
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="text-sm font-bold">{{ t('analytics.series.title') }}</div>
    <div
      v-for="entry in series"
      :key="entry.id"
      class="flex items-center gap-2 rounded border border-divide p-2 text-sm">
      <span
        class="h-3 w-3 rounded-full"
        :style="{ backgroundColor: entry.color ?? 'transparent' }"></span>
      <span class="grow truncate">{{ entry.name }}</span>
      <span class="text-xs text-dimmed">{{
        t(getChartSeriesType(entry.type)?.label ?? entry.type)
      }}</span>
      <ly-button
        class="danger px-2 py-0.5"
        :aria-label="t('common.delete')"
        @click="removeSeries(entry.id)">
        <ly-icon name="delete" class="w-3" />
      </ly-button>
    </div>

    <div class="flex flex-col gap-2 rounded border border-divide bg-highlight p-3 dark:bg-main">
      <div class="grid grid-cols-2 gap-2">
        <ly-select v-model="draft.type" label="analytics.series.type" :options="typeOptions" />
        <ly-select
          v-model="draft.chartType"
          label="analytics.series.chart-type"
          :options="chartTypeOptions" />
      </div>
      <ly-select
        v-if="draftType?.contentOptions"
        v-model="draft.cid"
        label="analytics.series.content"
        :options="contentOptions" />
      <div class="flex items-center gap-2">
        <input
          v-model="draft.name"
          type="text"
          class="grow text-sm"
          :placeholder="t('analytics.series.name')"
          @keydown.enter.prevent="addSeries" />
        <ly-color-picker v-if="!draftType?.members" v-model="draft.color" position="top" />
      </div>
      <div v-if="draftType?.tags && tags.length" class="text-xs">
        <div class="mb-1 text-dimmed">{{ t('analytics.series.tags') }}</div>
        <label v-for="tag in tags" :key="tag.id" class="mr-3 inline-flex items-center gap-1">
          <input
            type="checkbox"
            :checked="draft.tagIds.includes(tag.id)"
            @change="toggle(draft.tagIds, tag.id)" />
          {{ tag.name }}
        </label>
      </div>
      <div v-if="draftType?.members && members.length > 1" class="text-xs">
        <div class="mb-1 text-dimmed">{{ t('analytics.series.members') }}</div>
        <label
          v-for="member in members"
          :key="member.uid"
          class="mr-3 inline-flex items-center gap-1">
          <input
            type="checkbox"
            :checked="draft.uids.includes(member.uid)"
            @change="toggle(draft.uids, member.uid)" />
          {{ member.name }}
        </label>
      </div>
      <ly-button class="primary self-end text-xs" :disabled="!canAdd" @click="addSeries">
        {{ t('analytics.series.add') }}
      </ly-button>
    </div>
  </div>
</template>
