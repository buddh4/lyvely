<script lang="ts" setup>
import { onMounted, ref } from 'vue';
import type { ContentModel } from '@lyvely/core/shared';
import { t, useContentCreateStore, useGlobalDialogStore } from '@lyvely/web';
import { LyAddButton, LyDimmed, LyDividedList, LyListItem, LyLoader } from '@lyvely/ui';
import { MilestoneType, type MilestoneModel } from '../../shared';
import { useMilestonesClient } from '../milestones.store';

export interface IProps {
  content: ContentModel;
  mid: string | null;
}

const props = defineProps<IProps>();
const emit = defineEmits<{ select: [milestone: MilestoneModel | null] }>();
const client = useMilestonesClient();
const milestones = ref<MilestoneModel[]>();

onMounted(async () => {
  milestones.value = await client.plan({ wid: props.content.wid });
});

async function setMilestone(milestone: MilestoneModel | null) {
  try {
    await client.setMilestone({
      wid: props.content.wid,
      cid: props.content.id,
      mid: milestone?.id ?? null,
    });
    emit('select', milestone);
  } catch (e) {
    console.error(e);
    useGlobalDialogStore().showUnknownError();
  }
}

async function createMilestone() {
  const milestone: MilestoneModel | undefined = await useContentCreateStore().createContentType(
    MilestoneType.type
  );
  if (milestone) await setMilestone(milestone);
}
</script>

<template>
  <ul class="w-80 divide-y divide-divide md:w-96">
    <li class="px-4 py-3">
      <div class="flex items-center">
        <span class="text-sm font-bold">{{ t('milestones.title') }}</span>
        <ly-add-button class="m-auto" @click="createMilestone" />
      </div>
    </li>
    <li v-if="!milestones" class="p-4"><ly-loader /></li>
    <li v-else>
      <ly-divided-list>
        <ly-list-item :active="!mid" @click="setMilestone(null)">
          <span class="text-sm">{{ t('common.none') }}</span>
        </ly-list-item>
        <ly-list-item
          v-for="milestone in milestones"
          :key="milestone.id"
          :active="milestone.id === mid"
          @click="setMilestone(milestone)">
          <div class="flex w-64 items-center space-x-4">
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{{ milestone.content.title }}</p>
              <ly-dimmed
                v-if="milestone.content.text"
                :text="{ plain: milestone.content.text }"
                :truncate="true" />
            </div>
          </div>
        </ly-list-item>
        <ly-list-item v-if="!milestones.length" :disabled="true">
          <ly-dimmed class="text-sm" :text="'milestones.chooser.empty'" />
        </ly-list-item>
      </ly-divided-list>
    </li>
  </ul>
</template>
