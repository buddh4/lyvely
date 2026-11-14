<script lang="ts" setup>
import { ContentDetails, ContentMarkdown, t } from '@lyvely/web';
import { LyIcon } from '@lyvely/ui';
import type { ChartModel } from '../../shared';
import TimeSeriesChart from './TimeSeriesChart.vue';

export interface IProps {
  model: ChartModel;
}

defineProps<IProps>();
</script>

<template>
  <content-details :model="model">
    <template #image>
      <div class="flex h-8 w-8 justify-center rounded-full border border-divide bg-main">
        <router-link :to="{ name: 'Analytics' }">
          <ly-icon name="statistics" class="text-main" />
        </router-link>
      </div>
    </template>
    <template #body>
      <div v-if="model.content.text?.length" class="mb-4">
        <content-markdown :model="model" />
      </div>
      <time-series-chart
        v-if="model.config.series.length"
        :wid="model.wid"
        :cid="model.id"
        :version="model.meta.updatedAt?.toString()" />
      <p v-else class="text-sm text-dimmed">{{ t('analytics.messages.empty-series') }}</p>
    </template>
  </content-details>
</template>
