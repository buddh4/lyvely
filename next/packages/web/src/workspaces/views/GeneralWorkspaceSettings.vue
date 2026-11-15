<script lang="ts" setup>
import { useWorkspaceStore } from '../stores/workspace.store';
import { WorkspaceAvatar } from '../components';
import { t } from '../../i18n';
import { useUpdateWorkspaceStore } from '../stores';
import { storeToRefs } from 'pinia';
import { ISelectOptions, LyListPageSection, LyConfirmButton } from '@lyvely/ui';
import { getWorkspaceVisibilityOptions } from '../helpers';
import { UpdateAvatarModal } from '../../avatars';
import { computed, ref } from 'vue';
import { AvatarModel } from '@lyvely/legacy-interface';
import { v2, type Avatar } from '../../core';

const workspaceStore = useWorkspaceStore();
const { workspace } = storeToRefs(workspaceStore);
const updateStore = useUpdateWorkspaceStore();
const { setUpdateModel, submit, status } = updateStore;
const { model, validator } = storeToRefs(updateStore);
const showUpdateAvatarModal = ref(false);
const uploadAvatar = (file: File) => v2().core.workspaces.setAvatar({ wid: workspace.value!.id, file });

setUpdateModel(workspace.value!.id, workspace.value!.toEditModel());

const onAvatarUpdate = (avatar: Avatar) => {
  if (!workspace.value) return;
  workspace.value.avatar = new AvatarModel(avatar);
};

const canArchive = computed(() => workspaceStore.isOwner());

const visibilityOptions: ISelectOptions = getWorkspaceVisibilityOptions();
</script>

<template>
  <ly-list-page title="workspaces.settings.general.headline" aria-label="tags.view.aria.title">
    <ly-list-page-section>
      <ly-form-model
        id="workspace-settings"
        v-model="model"
        label-key="workspaces.settings.general"
        :validator="validator!">
        <div class="mb-2 flex flex-row items-stretch">
          <div class="w-full">
            <ly-text-field property="name" />
          </div>
          <button
            type="button"
            data-id="btn-change-avatar"
            class="ml-3 flex w-20 cursor-pointer items-center justify-center rounded border border-divide bg-highlight"
            @click="showUpdateAvatarModal = true">
            <workspace-avatar class="m-3" />
          </button>
          <update-avatar-modal
            v-model="showUpdateAvatarModal"
            :upload="uploadAvatar"
            @success="onAvatarUpdate" />
        </div>

        <div class="mb-2">
          <ly-select property="visibility" :options="visibilityOptions" />
        </div>

        <ly-textarea property="description" />

        <div class="mt-2 flex md:mt-4">
          <ly-button
            data-id="btn-submit-settings"
            class="primary ml-auto text-xs"
            :loading="status.isStatusLoading()"
            @click="submit">
            {{ t('common.update') }}
          </ly-button>
        </div>
      </ly-form-model>
    </ly-list-page-section>

    <ly-list-page-section v-if="canArchive" class="bg-red-200 dark:bg-red-950">
      <div class="flex">
        <ly-confirm-button
          v-if="canArchive && !workspace!.archived"
          data-id="archive-workspace"
          class="danger ml-auto text-xs"
          :options="{ text: 'workspaces.settings.general.archive.confirm' }"
          @click="updateStore.archive">
          {{ t('common.archive') }}
        </ly-confirm-button>
        <ly-confirm-button
          v-if="canArchive && workspace!.archived"
          data-id="restore-workspace"
          class="warning ml-auto text-xs"
          :options="{ text: 'workspaces.settings.general.restore.confirm' }"
          @click="updateStore.restore">
          {{ t('common.restore') }}
        </ly-confirm-button>
      </div>
    </ly-list-page-section>
  </ly-list-page>
</template>

<style scoped></style>
