<script setup lang="ts">
import { LyContentRoot } from '@lyvely/ui';
import { translate, usePageStore } from '@lyvely/web';
import { TimeSeriesCalendarPlan } from '@lyvely/time-series/web';
import { CreateHabitPermission } from '../../shared';
import { useHabitCalendarPlanStore } from '../habits.store';

usePageStore().setTitle([translate('habits.title')]);
const store = useHabitCalendarPlanStore();
</script>

<template>
  <ly-content-root>
    <time-series-calendar-plan
      :store="store"
      :create-permission="CreateHabitPermission"
      icon="habit"
      i18n-prefix="habits" />
  </ly-content-root>
</template>
