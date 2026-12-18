<script lang="ts" setup>
import { ContentDropdown, t, toContentDetails } from '@lyvely/web';
import type { ChartModel } from '../../shared';
import TimeSeriesChart from './TimeSeriesChart.vue';

defineProps<{ model: ChartModel }>();
</script>

<template>
  <div class="flex flex-col rounded border border-divide bg-main p-3 drop-shadow-md">
    <div class="flex items-center justify-between">
      <router-link :to="toContentDetails(model)" class="truncate font-bold">{{
        model.content.title
      }}</router-link>
      <content-dropdown :content="model" />
    </div>
    <time-series-chart
      v-if="model.config.series.length"
      :wid="model.wid"
      :cid="model.id"
      :version="model.meta.updatedAt?.toString()" />
    <p v-else class="py-8 text-center text-sm text-dimmed">
      {{ t('analytics.messages.empty-series') }}
    </p>
  </div>
</template>
