<script lang="ts" setup>
import { computed } from 'vue';
import { ContentDetails, ContentMarkdown, useWorkspaceFeatures } from '@lyvely/web';
import { AnalyticsFeature } from '@lyvely/analytics/shared';
import { TimeSeriesChart } from '@lyvely/analytics/web';
import { LyIcon } from '@lyvely/ui';
import { TimeSeriesDetailsValue } from '@lyvely/time-series/web';
import { JOURNAL_VALUE_SERIES, type JournalModel } from '../../shared';
import { useJournalCalendarPlanStore } from '../journals.store';

export interface IProps {
  model: JournalModel;
}

const props = defineProps<IProps>();
const store = useJournalCalendarPlanStore();

const { isEnabled: analyticsEnabled } = useWorkspaceFeatures(AnalyticsFeature.id);
// Text and selections have no numbers to chart.
const series = computed(() =>
  analyticsEnabled.value && ['number', 'timer'].includes(props.model.config.valueType)
    ? {
        id: 'value',
        type: JOURNAL_VALUE_SERIES,
        name: props.model.content.title ?? '',
        cid: props.model.id,
        chartType: 'bar' as const,
      }
    : undefined
);
</script>

<template>
  <content-details :model="model">
    <template #image>
      <div class="flex h-8 w-8 justify-center rounded-full border border-divide bg-main">
        <router-link :to="{ name: 'Journals' }">
          <ly-icon name="journal" class="text-main" />
        </router-link>
      </div>
    </template>
    <template #body>
      <div v-if="model.content.text?.length" class="mb-4">
        <content-markdown :model="model" />
      </div>
      <time-series-chart v-if="series" :wid="model.wid" :series="series" height="200px" />
    </template>
    <template #footer>
      <time-series-details-value :model="model" :store="store" />
    </template>
  </content-details>
</template>
