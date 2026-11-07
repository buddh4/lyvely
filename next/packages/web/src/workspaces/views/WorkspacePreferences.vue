<script lang="ts" setup>
import { getFallbackLocale, t } from '../../i18n';
import { storeToRefs } from 'pinia';
import { computed } from 'vue';
import { getDefaultCalendarPreferences, getLocalizedDayName } from '@lyvely/dates';
import { LyModal } from '@lyvely/ui';
import {
  USER_SETTING_CALENDAR_PREFERENCE_YEARSTART,
  USER_SETTING_CALENDAR_PREFERENCE_WEEKSTART,
} from '@lyvely/legacy-interface';
import { useWorkspaceCalendarPreferencesStore, useWorkspaceStore } from '../stores';

const workspaceStore = useWorkspaceStore();
const { workspace } = storeToRefs(workspaceStore);
const store = useWorkspaceCalendarPreferencesStore();

const { setWeekStart, reset, setYearStart, status } = store;
const { showWeekStartModal, weekStart, showYearStartModal, yearStart } = storeToRefs(store);

const weekStartName = computed(() => {
  let { weekStart } = getDefaultCalendarPreferences(workspace.value!.locale || getFallbackLocale());
  weekStart = workspaceStore.getSetting<number>(
    USER_SETTING_CALENDAR_PREFERENCE_WEEKSTART,
    weekStart
  );
  return getLocalizedDayName(weekStart, 'long', workspace.value!.locale || getFallbackLocale());
});

const weekStrategy = [
  t('workspaces.i18n.week-strategy.0'),
  t('workspaces.i18n.week-strategy.1'),
  t('workspaces.i18n.week-strategy.2'),
  t('workspaces.i18n.week-strategy.3'),
  t('workspaces.i18n.week-strategy.4'),
  t('workspaces.i18n.week-strategy.5'),
  t('workspaces.i18n.week-strategy.6'),
];

const yearStartName = computed(() => {
  let { yearStart } = getDefaultCalendarPreferences(workspace.value!.locale || getFallbackLocale());
  yearStart = workspaceStore.getSetting<number>(
    USER_SETTING_CALENDAR_PREFERENCE_YEARSTART,
    yearStart
  );
  return weekStrategy[yearStart];
});

const padding = 'py-2 md:py-4';
</script>

<template>
  <ly-list-page title="workspaces.settings.preferences.headline" aria-label="tags.view.aria.title">
    <ly-list-page-section>
      <ly-responsive>
        <ly-table class="border-collapse">
          <template #body>
            <tr class="border-b border-divide">
              <th :class="['w-3/4 text-left', padding]">
                {{ t('workspaces.i18n.week-start') }}
              </th>
              <td :class="padding">
                <ly-button class="secondary text-xs md:text-sm" @click="showWeekStartModal = true">
                  {{ weekStartName }}
                </ly-button>
              </td>
            </tr>
            <tr>
              <th :class="['w-3/4 text-left', padding]">
                <div class="flex flex-col">
                  <div>
                    {{ t('workspaces.i18n.year-start') }}
                  </div>
                  <ly-dimmed class="text-xs">
                    {{ t('workspaces.i18n.year-start-info') }}
                  </ly-dimmed>
                </div>
              </th>
              <td :class="padding">
                <ly-button class="secondary text-xs md:text-sm" @click="showYearStartModal = true">
                  {{ t(yearStartName) }}
                </ly-button>
              </td>
            </tr>
          </template>
        </ly-table>
      </ly-responsive>
    </ly-list-page-section>
  </ly-list-page>

  <ly-modal
    v-model="showWeekStartModal"
    title="workspaces.i18n.week-start"
    :is-loading="status.isStatusLoading()"
    @submit="setWeekStart"
    @cancel="reset">
    <div class="flex flex-col gap-2">
      <div
        v-for="(n, i) in 6"
        :key="i"
        class="flex cursor-pointer rounded p-3 hover:bg-highlight"
        @click="weekStart = i">
        <div class="flex-grow">
          {{ getLocalizedDayName(i, 'long', workspace!.locale) }}
        </div>
        <ly-radio v-model="weekStart" :value="i" />
      </div>
    </div>
  </ly-modal>

  <ly-modal
    v-model="showYearStartModal"
    title="workspaces.i18n.week-start"
    :is-loading="status.isStatusLoading()"
    @submit="setYearStart"
    @cancel="reset">
    <div class="flex flex-col gap-2">
      <div
        v-for="(n, i) in 6"
        :key="i"
        class="flex cursor-pointer rounded p-3 hover:bg-highlight"
        @click="yearStart = i">
        <div class="flex-grow">
          {{ weekStrategy[i] }}
        </div>
        <ly-radio v-model="yearStart" :value="i" />
      </div>
    </div>
  </ly-modal>
</template>

<style scoped></style>
