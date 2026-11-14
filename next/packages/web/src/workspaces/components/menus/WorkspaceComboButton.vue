<script lang="ts" setup>
import { usePageStore } from '../../../ui';
import { computed } from 'vue';
import { useWorkspaceStore } from '../../stores/workspace.store';
import WorkspaceRelationsChooser from './WorkspaceRelationsChooser.vue';
import { getScaledProgress } from '@lyvely/legacy-interface';
import { LyDropdown } from '@lyvely/ui';
import WorkspaceAvatar from '../WorkspaceAvatar.vue';
import { t } from '../../../i18n';
import { useLiveWorkspaces } from '../../../live/composables/use-live-entities';

const workspaceStore = useWorkspaceStore();
const pageStore = usePageStore();

const { toggleSidebar } = pageStore;
const liveWorkspaces = useLiveWorkspaces();
// The live model follows score changes; visitors aren't members, so they see the score the workspace loaded with.
const score = computed(
  () =>
    liveWorkspaces.value.find((workspace) => workspace.id === workspaceStore.workspace?.id)?.score ??
    workspaceStore.workspace?.score ??
    0
);
const formattedScore = computed(() => {
  if (!score.value) return 0;

  return Intl.NumberFormat('en-us', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(score.value);
});

const progress = computed(() => getScaledProgress(score.value || 0));
</script>

<template>
  <ly-dropdown position="right">
    <template #trigger="{ toggle }">
      <div data-id="workspace-combo-button" class="flex items-stretch justify-center">
        <ly-button
          class="rounded-l-2xl rounded-r-none border border-r-0 border-divide px-3 py-2"
          @click="toggleSidebar">
          <ly-icon name="menu" class="w-3" style="margin-top: -3px" />
        </ly-button>

        <div
          role="button"
          class="flex items-center justify-center gap-2 border border-divide px-3"
          :aria-label="t('layout.aria.toggle-sidebar')"
          aria-controls="sidebar"
          @click="toggleSidebar">
          <workspace-avatar data-id="active-workspace-avatar" class="md:hidden" />

          <div class="flex flex-col">
            <div class="flex items-center justify-center text-xs">
              <transition
                name="score-icon"
                mode="out-in"
                enter-active-class="animate__animated animate_svg_flip"
                leave-active-class="">
                <ly-icon :key="score" name="score" class="text-success" />
              </transition>

              <transition
                name="score"
                mode="out-in"
                enter-active-class="animate__animated animate__faster animate__bounceIn"
                leave-active-class="animate__animated animate__faster animate__bounceOut">
                <div :key="score" class="score-value ml-0.5 inline-block">
                  <span>{{ formattedScore }}</span>
                </div>
              </transition>
            </div>

            <ly-progress-bar class="h-1.5" :progress="progress" />
          </div>
        </div>

        <ly-button
          data-id="btn-toggle-workspace-relations"
          class="rounded-l-none rounded-r-2xl border border-l-0 border-divide px-3"
          @click="toggle">
          <ly-icon style="margin-top: -1px" name="caret-down" />
        </ly-button>
      </div>
    </template>

    <template #default>
      <suspense>
        <workspace-relations-chooser />
        <template #fallback>
          <div class="h-40">
            <ly-loader class="h-40 w-64 md:w-96" />
          </div>
        </template>
      </suspense>
    </template>
  </ly-dropdown>
</template>

<style scoped>
.score-value {
  min-width: 1em;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.icon-score {
  width: 14px;
  margin-top: -4px;
  margin-right: 2px;
  fill: currentColor;
}

.animate_svg_flip {
  backface-visibility: visible;
  animation-name: flip_svg;
}

@keyframes flip_svg {
  from {
    transform: perspective(400px) scale3d(1, 1, 1) translate3d(0, 0, 0) rotate3d(0, 1, 0, -360deg);
    animation-timing-function: ease-out;
  }

  40% {
    transform: perspective(400px) scale3d(1, 1, 1) translate3d(0, 0, 0) rotate3d(0, 1, 0, -190deg);
    animation-timing-function: ease-out;
  }

  50% {
    transform: perspective(400px) scale3d(1, 1, 1) translate3d(0, 0, 0) rotate3d(0, 1, 0, -170deg);
    animation-timing-function: ease-in;
  }

  80% {
    transform: perspective(400px) scale3d(1, 1, 1) translate3d(0, 0, 0) rotate3d(0, 1, 0, 0deg);
    animation-timing-function: ease-in;
  }

  to {
    transform: perspective(400px) scale3d(1, 1, 1) translate3d(0, 0, 0) rotate3d(0, 1, 0, 0deg);
    animation-timing-function: ease-in;
  }
}
</style>
