<script lang="ts" setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { formatDate } from '@lyvely/dates';
import { ContentDetails, getContentTypeOptions, t, toContentDetails } from '@lyvely/web';
import { LyIcon, LyMarkdownView, LyProgressBar, LyTruncate } from '@lyvely/ui';
import type { MilestoneModel, MilestoneRelation } from '../../shared';
import { ROUTE_MILESTONES_HOME_NAME } from '../milestones.constants';
import { useMilestonesClient } from '../milestones.store';

export interface IProps {
  model: MilestoneModel;
}

const props = defineProps<IProps>();
const router = useRouter();
const relations = ref<MilestoneRelation[]>([]);

const progress = computed(() => {
  const progresses = relations.value
    .map((relation) => relation.progress)
    .filter((value) => value !== undefined);
  return progresses.length
    ? progresses.reduce((sum, value) => sum + value, 0) / progresses.length
    : undefined;
});

onMounted(async () => {
  relations.value = await useMilestonesClient().relations({
    wid: props.model.wid,
    mids: [props.model.id],
    date: formatDate(new Date()),
  });
});

const openRelation = (relation: MilestoneRelation) =>
  router.push(toContentDetails({ id: relation.cid, wid: props.model.wid }));
const getIcon = (relation: MilestoneRelation) => getContentTypeOptions(relation.type)?.icon;
</script>

<template>
  <content-details :model="model">
    <template #image>
      <div class="flex h-8 w-8 justify-center rounded-full border border-divide bg-main">
        <router-link :to="{ name: ROUTE_MILESTONES_HOME_NAME }">
          <ly-icon name="target" class="text-main" />
        </router-link>
      </div>
    </template>
    <template #body>
      <ly-progress-bar v-if="progress !== undefined" :progress="progress" />
      <div v-if="model.content.text" class="my-4 text-sm">
        <ly-markdown-view :md="model.content.text" class="text-sm" />
      </div>
      <table v-if="relations.length" class="mt-4 table-auto border-collapse text-xs">
        <tbody>
          <tr
            v-for="relation in relations"
            :key="relation.cid"
            class="cursor-pointer hover:bg-highlight"
            @click="openRelation(relation)">
            <td class="px-4 py-2 pl-2 text-left">
              <ly-icon v-if="getIcon(relation)" :name="getIcon(relation)!" />
            </td>
            <td class="px-4 py-2 pl-2 text-left">
              <span class="font-bold">
                <ly-truncate :max="20" :text="relation.title || relation.text || relation.type" />
              </span>
            </td>
            <td class="w-40 px-4 py-2 pl-8 text-center">
              <ly-progress-bar
                v-if="relation.progress !== undefined"
                :progress="relation.progress" />
              <span v-else>-</span>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-else class="mt-4 w-fit">
        <span class="text-xs">{{ t('milestones.messages.no_relations') }}</span>
      </div>
    </template>
  </content-details>
</template>
