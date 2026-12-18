<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import { storeToRefs } from 'pinia';
import type { EChartsType } from 'echarts/core';
import { formatDate } from '@lyvely/dates';
import { t, useI18nStore, usePageStore } from '@lyvely/web';
import { LyButton, LyLoader } from '@lyvely/ui';
import {
  CHART_RANGES,
  type ChartData,
  type ChartRange,
  type ChartSeriesConfig,
} from '../../shared';
import { useAnalyticsClient } from '../analytics.client';

interface IProps {
  wid: string;
  /** A saved chart, or a single series, e.g. a habit's values on its details. */
  cid?: string;
  series?: ChartSeriesConfig;
  /** Changes reload the data, e.g. the chart's updated time. */
  version?: string | number;
  height?: string;
}

const props = withDefaults(defineProps<IProps>(), {
  cid: undefined,
  series: undefined,
  version: undefined,
  height: '250px',
});

const client = useAnalyticsClient();
const chartRoot = ref<HTMLElement>();
const chart = shallowRef<EChartsType>();
const range = ref<ChartRange>('7D');
const data = ref<ChartData>();
const loading = ref(false);
const { isDark } = storeToRefs(usePageStore());
const { locale } = useI18nStore();

const failed = computed(() => data.value?.series.filter((series) => series.error) ?? []);

async function load() {
  loading.value = true;
  try {
    const input = { wid: props.wid, date: formatDate(new Date()), range: range.value };
    data.value = props.cid
      ? await client.data({ ...input, cid: props.cid })
      : await client.seriesData({ ...input, series: props.series! });
  } finally {
    loading.value = false;
  }
}

/** Axis labels in the viewer's language: days as "14 Nov", months as "Nov 2026". */
function formatBucket(bucket: string) {
  const [year, month, day] = bucket.split('-').map(Number) as [number, number, number?];
  const date = new Date(year, month - 1, day ?? 1);
  return day
    ? date.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
    : date.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
}

async function render() {
  if (!chartRoot.value || !data.value) return;
  const { init } = await import('../echarts');
  chart.value ??= init(chartRoot.value);
  const textStyle = { color: isDark.value ? '#f3f4f6' : '#4b5563' };
  const series = data.value.series
    .filter((s) => !s.error)
    .map((s) => ({
      name: s.name,
      type: s.chartType,
      color: s.color,
      smooth: true,
      data: data.value!.buckets.map((bucket) => s.values[bucket] ?? 0),
    }));
  chart.value.setOption(
    {
      tooltip: { trigger: 'axis' },
      textStyle,
      legend: { textStyle, data: series.map((s) => s.name) },
      grid: { left: 40, right: 16, top: 40, bottom: 24 },
      xAxis: { type: 'category', data: data.value.buckets.map(formatBucket) },
      yAxis: { type: 'value' },
      series,
    },
    true
  );
}

const onResize = () => chart.value?.resize();

watch([range, () => props.cid, () => props.series, () => props.version], () => void load(), {
  deep: true,
});
watch([data, isDark], () => void render());
onMounted(() => {
  void load();
  window.addEventListener('resize', onResize);
});
onUnmounted(() => {
  window.removeEventListener('resize', onResize);
  chart.value?.dispose();
});
</script>

<template>
  <div class="w-full">
    <div class="my-2 flex gap-1.5 text-xs">
      <ly-button
        v-for="option in CHART_RANGES"
        :key="option"
        class="secondary outlined inline-flex items-center px-1 py-0.5 text-xs"
        :text="`analytics.ranges.${option}`"
        :active="range === option"
        @click="range = option" />
      <ly-loader v-if="loading" class="ml-auto h-4 w-4" />
    </div>
    <p v-for="series in failed" :key="series.sid" class="text-xs text-danger">
      {{ series.name }}: {{ t('analytics.messages.series-error') }}
    </p>
    <div ref="chartRoot" :style="{ width: '100%', height }"></div>
  </div>
</template>
