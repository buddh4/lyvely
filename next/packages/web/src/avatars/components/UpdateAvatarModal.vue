<script setup lang="ts">
import { LyModal } from '@lyvely/ui';
import { loadingStatus, useStatus, type Avatar } from '../../core';
import { computed, nextTick, ref, watch } from 'vue';
import Cropper from 'cropperjs';
import 'cropperjs/dist/cropper.min.css';
import { useFlashStore } from '../../ui';

/** Width and height of uploaded avatars in pixels. */
const AVATAR_SIZE = 150;

const props = defineProps<{
  modelValue: boolean;
  /** Stores the cropped image, e.g. with `account.setAvatar`, and returns the new avatar. */
  upload: (file: File) => Promise<Avatar>;
}>();

const emit = defineEmits<{
  success: [avatar: Avatar];
  'update:modelValue': [value: boolean];
}>();

const status = useStatus();
const showCropImageModal = ref(false);
const showUpdateAvatarModal = ref(false);
const fileInput = ref<HTMLInputElement>();
let cropper: Cropper | undefined;

async function updateAvatar() {
  if (!cropper) return;
  cropper
    .getCroppedCanvas({ width: AVATAR_SIZE, height: AVATAR_SIZE })
    .toBlob(uploadAvatar, 'image/jpeg', 1);
}

async function uploadAvatar(blob: Blob | null) {
  if (!blob) return;

  const file = new File([blob], 'avatar.jpeg', { type: 'image/jpeg' });
  try {
    await setAvatar(loadingStatus(props.upload(file), status));
  } catch (e) {
    useFlashStore().addUnknownErrorFlash();
  }

  show.value = false;
}

async function setAvatar(promise: Promise<Avatar>) {
  const avatar = await promise;
  emit('success', avatar);
  reset();
}

watch(showCropImageModal, (show) => {
  if (!show) reset();
});

function cropImageFile(file: Blob) {
  const reader = new FileReader();

  reader.addEventListener('load', () => {
    showCropImageModal.value = true;
    nextTick(() => {
      const imagePreview = document.getElementById('imagePreview') as HTMLImageElement;
      imagePreview!.src = <any>reader.result;
      cropper = new Cropper(imagePreview!, {
        aspectRatio: 1,
        viewMode: 3,
        zoomable: false,
      });
    });
  });

  reader.readAsDataURL(file);
}

function reset() {
  status.resetStatus();
  cropper = undefined;
  showCropImageModal.value = false;
  showUpdateAvatarModal.value = false;
  if (fileInput.value) {
    fileInput.value.value = '';
  }
}

function selectNewAvatar() {
  showUpdateAvatarModal.value = false;
  setTimeout(() => {
    fileInput.value?.click();
  }, 50);
}

function processNewAvatar() {
  if (!fileInput.value?.files?.length) return;
  cropImageFile(fileInput.value.files[0]);
}

const show = computed({
  get: () => props.modelValue,
  set: (val: boolean) => emit('update:modelValue', val),
});
</script>

<template>
  <div>
    <input
      ref="fileInput"
      data-id="avatar-input"
      type="file"
      class="hidden"
      @change="processNewAvatar" />
    <ly-modal v-model="show" title="avatar.title" :show-footer="false">
      <div class="flex flex-col items-stretch space-y-1">
        <ly-button
          data-id="btn-upload-avatar"
          class="primary"
          text="avatar.upload"
          @click="selectNewAvatar" />
      </div>
    </ly-modal>
    <ly-modal v-model="showCropImageModal" width="2xl" title="cropper.title" @submit="updateAvatar">
      <div>
        <img id="imagePreview" src="" alt="Image preview" style="display: block; max-width: 100%" />
      </div>
    </ly-modal>
  </div>
</template>

<style scoped></style>
