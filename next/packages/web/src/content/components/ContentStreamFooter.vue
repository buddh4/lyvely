<script lang="ts" setup>
import ContentStreamFilterNavigation from './ContentStreamFilterNavigation.vue';
import type { ContentModel } from '@lyvely/core/shared';
import { ProfileType, useMessagePermissions } from '@lyvely/legacy-interface';
import { useCreateMessageStore } from '../../messages/stores/message.store';
import { storeToRefs } from 'pinia';
import { useProfileStore } from '../../profiles/stores/profile.store';
import { onMounted, ref } from 'vue';
import { useContentStreamFilter, useContentCreateStore } from '../stores';
import { focusIfNotTouchScreen } from '@lyvely/ui';
import { useProfilePermissions } from '../../profiles';
import { t } from '../../i18n';
import { useSwipe } from '@vueuse/core';
import { usePageStore } from '../../ui';

export interface IProps {
  parent?: ContentModel;
}

const props = defineProps<IProps>();

const { showMobileDrawer } = storeToRefs(usePageStore());
const { filter } = useContentStreamFilter();
const emits = defineEmits(['contentCreated']);

const messageInput = ref<HTMLTextAreaElement>();
const root = ref<HTMLElement>();

const createMessageStore = useCreateMessageStore();
const { model } = storeToRefs(createMessageStore);

const { isAllowed: canCreateMessage } = useProfilePermissions(useMessagePermissions().Create);

async function submitMessage(evt: KeyboardEvent) {
  if (!evt?.shiftKey) {
    const newMessage = await createMessageStore.submit(filter.value.parentId);
    emits('contentCreated', newMessage);
    messageInput.value!.style.height = 'auto';
  }
}

async function openCreateContentModal() {
  const tagNames = useProfileStore().tagIdsToNames(filter.value.tagIds);
  useContentCreateStore().createAnyContent({
    title: model.value.text,
    tagNames,
    parentId: props.parent?.id,
  });
  model.value.text = '';
}

const profileStore = useProfileStore();
const placeholderKey =
  profileStore.profile!.type === ProfileType.User
    ? 'stream.editor.placeholder_single_user'
    : 'stream.editor.placeholder_multi_user';

const onInputKeydown = (evt: KeyboardEvent) => {
  if (evt.ctrlKey && evt.key === '+') {
    evt.preventDefault();
    openCreateContentModal();
  } else if (evt.key === 'Enter' && !evt.shiftKey) {
    evt.preventDefault();
  }
};

function autoAlignHeight() {
  setTimeout(() => {
    const textarea = messageInput.value!;
    if (textarea.offsetHeight < 350 || textarea.offsetHeight > textarea.scrollHeight) {
      textarea.style.height = 'auto';
      textarea.style.height = Math.min(textarea.scrollHeight, 350) + 'px';
    }
  });
}

const { direction } = useSwipe(root, {
  onSwipeEnd(e: TouchEvent) {
    if (!showMobileDrawer.value && direction.value === 'up') {
      e.stopPropagation();
      showMobileDrawer.value = true;
    }
  },
});

onMounted(() => {
  focusIfNotTouchScreen(messageInput.value);
  messageInput.value?.addEventListener('input', () => autoAlignHeight());
});
</script>

<template>
  <div ref="root" class="bg-main p-2 md:p-4">
    <div>
      <content-stream-filter-navigation />
    </div>
    <div v-if="canCreateMessage" class="mt-2 flex flex-col md:mt-4">
      <div class="flex items-end gap-1 md:gap-3">
        <ly-button
          data-id="btn-stream-add"
          class="primary flex h-10 w-10 items-center rounded-full"
          @click="openCreateContentModal">
          <ly-icon name="plus"></ly-icon>
        </ly-button>

        <div
          class="relative flex flex-grow overflow-hidden rounded-3xl bg-gray-100 px-3.5 py-2 dark:bg-highlight">
          <textarea
            ref="messageInput"
            v-model.trim="model.text"
            data-id="stream-input"
            rows="1"
            type="text"
            class="plain scrollbar-thin focus-hidden focus:ring-none w-full resize-none overflow-auto border-0 bg-transparent p-0 focus:shadow-none focus:outline-none disabled:cursor-pointer"
            :placeholder="t(placeholderKey)"
            @keyup.enter="submitMessage"
            @keydown="onInputKeydown"
            @paste="autoAlignHeight" />
        </div>

        <ly-button
          class="primary flex h-10 w-10 items-center rounded-full"
          data-id="btn-stream-submit"
          @click="submitMessage">
          <ly-icon name="send"></ly-icon>
        </ly-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.chat-input {
  box-shadow: none;
}
</style>
