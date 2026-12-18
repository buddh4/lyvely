<script lang="ts" setup>
import { computed, onMounted, ref, toRaw } from 'vue';
import { storeToRefs } from 'pinia';
import {
  t,
  translate,
  useContentCreateStore,
  useLiveEntities,
  usePageStore,
  useWorkspacePermissions,
  useWorkspaceStore,
} from '@lyvely/web';
import { LyContentRoot, LyFloatingAddButton, LyIcon, LyLoader } from '@lyvely/ui';
import { ChartType, CreateChartPermission, type ChartModel } from '../../shared';
import { useAnalyticsClient } from '../analytics.client';
import ChartCard from './ChartCard.vue';

usePageStore().setTitle([translate('analytics.title')]);

const client = useAnalyticsClient();
const { workspace } = storeToRefs(useWorkspaceStore());
const { isAllowed: canCreate } = useWorkspacePermissions(CreateChartPermission);
const charts = ref<ChartModel[]>();

const visibleCharts = computed(() => (charts.value ?? []).filter((chart) => !chart.meta.archived));

onMounted(async () => {
  charts.value = await client.list({ wid: workspace.value!.id, limit: 100 });
});

// Charts created or changed elsewhere, e.g. in another tab, show up without a reload.
useLiveEntities(
  () => ({
    entity: 'content',
    scope: 'workspace',
    params: { wid: workspace.value?.id ?? '' },
    filter: [{ type: ChartType.type }],
    snapshot: false,
  }),
  (change) => {
    if (!charts.value || change.type === 'resync') return;
    const id = change.type === 'remove' ? change.id : change.model.id;
    const rest = charts.value.filter((chart) => chart.id !== id);
    charts.value =
      change.type === 'upsert'
        ? [structuredClone(toRaw(change.model)) as ChartModel, ...rest]
        : rest;
  }
);

const createChart = () => {
  if (canCreate.value) void useContentCreateStore().createContentType(ChartType.type);
};
</script>

<template>
  <ly-content-root>
    <ly-loader v-if="!charts" />
    <div v-else class="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-4">
      <chart-card v-for="chart in visibleCharts" :key="chart.id" :model="chart" />
      <div
        v-if="!visibleCharts.length"
        :class="[
          'flex flex-col items-center justify-center rounded border border-divide p-8',
          { 'cursor-pointer': canCreate },
        ]"
        :role="canCreate ? 'button' : ''"
        @click="createChart">
        <ly-icon name="statistics" class="w-20 text-gray-300 dark:text-gray-500" />
        <span class="font-semibold">{{
          t(canCreate ? 'analytics.messages.empty-create' : 'analytics.messages.empty')
        }}</span>
      </div>
    </div>
    <ly-floating-add-button v-if="canCreate" @click="createChart" />
  </ly-content-root>
</template>
