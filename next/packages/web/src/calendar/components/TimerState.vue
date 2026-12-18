<script lang="ts" setup>
import { formatTime, msToTime } from '@lyvely/dates';
import { isTimerStarted, timerTotal, type Timer } from '@lyvely/core/shared';
import { computed, onUnmounted, ref, watch } from 'vue';

export interface IProps {
  model: Timer;
  min?: number;
  optimal?: number;
  max?: number;
  startable?: boolean;
  showTimeOnInit?: boolean;
  autoClose?: boolean;
}

const props = withDefaults(defineProps<IProps>(), {
  startable: true,
  showTimeOnInit: true,
  autoClose: true,
  min: undefined,
  optimal: undefined,
  max: undefined,
});

const emit = defineEmits(['start', 'stop', 'update']);
const isStarted = computed(() => isTimerStarted(props.model));
const showTimerEdit = ref(false);
const timerEditValue = ref(0);

const timerValue = ref(timerTotal(props.model));
const formattedTimerValue = computed(() => formatTime(msToTime(timerValue.value)));

let timerInterval: ReturnType<typeof setInterval>;
function syncTimerState(start: boolean) {
  if (timerInterval) clearInterval(timerInterval);
  timerValue.value = timerTotal(props.model);
  if (start) {
    timerInterval = setInterval(() => {
      if (props.max && timerTotal(props.model) >= props.max) {
        timerValue.value = props.max;
        clearInterval(timerInterval);
        emit('stop');
      } else {
        timerValue.value = timerTotal(props.model);
      }
    }, 1000);
  }
}

onUnmounted(() => clearInterval(timerInterval));

const textColorClass = computed(() => {
  if (props.min && timerValue.value <= props.min) {
    return 'text-warning';
  }

  if (props.optimal && timerValue.value >= props.optimal!) {
    return 'text-success';
  }

  if (timerValue.value) {
    return 'text-info';
  }

  return '';
});

function setEditTimer() {
  timerEditValue.value = timerValue.value;
  showTimerEdit.value = true;
}

function submitEditTimer() {
  showTimerEdit.value = false;
  emit('update', timerEditValue.value);
}

// The timer changes as a whole, e.g. after an update from the server or another session.
watch(
  () => props.model,
  () => syncTimerState(isStarted.value)
);
syncTimerState(isStarted.value);
</script>

<template>
  <div class="flex h-5 items-center gap-2">
    <a
      v-if="showTimeOnInit || timerValue > 0"
      role="link"
      :class="['cursor-pointer text-sm', textColorClass]"
      @click="setEditTimer"
      >{{ formattedTimerValue }}</a
    >
    <ly-button
      v-if="startable && !isStarted"
      class="flex h-5 w-5 items-center justify-center rounded-full border border-divide bg-main px-0 py-0 text-sm"
      @click="emit('start')">
      <ly-icon name="play" class="w-3 text-primary" />
    </ly-button>
    <ly-button
      v-if="isStarted"
      class="flex h-5 w-5 items-center justify-center rounded-full border border-divide bg-main px-0 py-0 text-sm"
      @click="emit('stop')">
      <ly-icon name="stop" class="w-3 text-danger" />
    </ly-button>
  </div>
  <ly-modal v-model="showTimerEdit" title="timer.edit.title" @submit="submitEditTimer">
    <ly-time-number-input v-model="timerEditValue" :max="max || undefined" />
  </ly-modal>
</template>

<style scoped></style>
