<script lang="ts" setup>
import { ContentDetails, ContentMarkdown } from '@lyvely/web';
import { LyIcon } from '@lyvely/ui';
import { TimeSeriesDetailsValue } from '@lyvely/time-series/web';
import type { JournalModel } from '../../shared';
import { useJournalCalendarPlanStore } from '../journals.store';

export interface IProps {
  model: JournalModel;
}

defineProps<IProps>();
const store = useJournalCalendarPlanStore();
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
    </template>
    <template #footer>
      <time-series-details-value :model="model" :store="store" />
    </template>
  </content-details>
</template>
