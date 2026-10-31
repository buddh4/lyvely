<script lang="ts" setup>
import { IWebNotification } from '@lyvely-next/legacy-interface';
import { computed } from 'vue';
import RelativeTime from '../../calendar/components/RelativeTime.vue';

export interface IProps {
  notification: IWebNotification;
}

const props = defineProps<IProps>();

const cssClass = computed(() => [
  'flex border-l-4 hover:bg-highlight cursor-pointer',
  { 'border-transparent': props.notification.seen },
  {
    'hover:border-slate-200 dark:hover:border-slate-600': props.notification.seen,
  },
  { 'border-pop': !props.notification.seen },
]);
</script>

<template>
  <div :class="cssClass">
    <div class="w-12 p-2">
      <ly-avatar
        v-if="notification.userInfo"
        :guid="notification.userInfo.imageGuid"
        :name="notification.userInfo.name" />
      <ly-avatar
        v-else-if="notification.profileInfo"
        :guid="notification.profileInfo.imageGuid"
        :name="notification.profileInfo.name" />
    </div>
    <div class="flex w-full flex-col gap-1 p-2 pl-0 text-sm">
      <div class="line-clamp-2" v-html="notification.body"></div>
      <relative-time :ts="notification.sortOrder" />
    </div>
  </div>
</template>

<style scoped></style>
