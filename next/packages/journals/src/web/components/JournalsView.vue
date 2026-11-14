<script setup lang="ts">
import { LyContentRoot } from '@lyvely/ui';
import { translate, usePageStore } from '@lyvely/web';
import { TimeSeriesCalendarPlan } from '@lyvely/time-series/web';
import { CreateJournalPermission } from '../../shared';
import { useJournalCalendarPlanStore } from '../journals.store';

usePageStore().setTitle([translate('journals.title')]);
const store = useJournalCalendarPlanStore();
</script>

<template>
  <ly-content-root>
    <time-series-calendar-plan
      :store="store"
      :create-permission="CreateJournalPermission"
      icon="journal"
      i18n-prefix="journals" />
  </ly-content-root>
</template>
