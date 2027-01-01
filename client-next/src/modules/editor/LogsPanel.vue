<script setup lang="ts">
import { ScrollText, X } from '@lucide/vue';
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import EmptyState from '@/components/EmptyState.vue';
import { useStored } from '@/composables/useStored';
import type { LogEntry } from './logs';

const props = defineProps<{ logs: LogEntry[]; hidden: boolean }>();
defineEmits<{ clear: []; close: []; show: [] }>();

const ROW_HEIGHT = 22;
const DEFAULT_HEIGHT = 39 + ROW_HEIGHT * 5;
const MIN_HEIGHT = 39 + ROW_HEIGHT * 2;
const MAX_HEIGHT = 520;
const MIN_EDITOR_HEIGHT = 120;

const panel = ref<HTMLDivElement>();
const body = ref<HTMLDivElement>();
const height = useStored('sf-editor-logs-height', DEFAULT_HEIGHT);
const resizing = ref(false);
let start = { y: 0, height: DEFAULT_HEIGHT };

const current = () => (Number.isFinite(height.value) ? height.value : DEFAULT_HEIGHT);
function setHeight(requested: number) {
  const available = (panel.value?.parentElement?.clientHeight ?? MAX_HEIGHT) - MIN_EDITOR_HEIGHT;
  height.value = Math.round(Math.max(MIN_HEIGHT, Math.min(requested, MAX_HEIGHT, available)));
}

const move = (event: PointerEvent) => setHeight(start.height + start.y - event.clientY);
function stop() {
  resizing.value = false;
  window.removeEventListener('pointermove', move);
  window.removeEventListener('pointerup', stop);
  window.removeEventListener('pointercancel', stop);
}
function drag(event: PointerEvent) {
  start = { y: event.clientY, height: panel.value?.offsetHeight ?? DEFAULT_HEIGHT };
  resizing.value = true;
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}

function onKeyDown(event: KeyboardEvent) {
  const step = event.shiftKey ? 50 : 10;
  const next = { ArrowUp: current() + step, ArrowDown: current() - step, Home: MIN_HEIGHT, End: MAX_HEIGHT }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  setHeight(next);
}

const fit = () => setHeight(current());
onMounted(() => {
  fit();
  window.addEventListener('resize', fit);
});
onUnmounted(() => {
  stop();
  window.removeEventListener('resize', fit);
});
watch(
  () => props.logs.length,
  () => nextTick(() => body.value && (body.value.scrollTop = body.value.scrollHeight)),
);
</script>

<template>
  <button v-if="hidden" type="button" class="logs-reopen" @click="$emit('show')">
    <ScrollText :size="14" aria-hidden="true" /> Logs{{ logs.length ? ` (${logs.length})` : '' }}
  </button>
  <div v-else ref="panel" class="logs-panel" :class="{ 'is-resizing': resizing }" :style="{ height: `${current()}px` }">
    <div
      class="logs-resize-handle"
      role="separator"
      aria-label="Resize logs panel"
      aria-orientation="horizontal"
      :aria-valuemin="MIN_HEIGHT"
      :aria-valuemax="MAX_HEIGHT"
      :aria-valuenow="current()"
      tabindex="0"
      title="Drag to resize logs. Double-click to reset."
      @pointerdown.prevent="drag"
      @dblclick="setHeight(DEFAULT_HEIGHT)"
      @keydown="onKeyDown"
    />
    <div class="logs-panel-head">
      <b>Logs</b>
      <span class="flex items-center gap-3">
        <button type="button" class="link" :disabled="!logs.length" @click="$emit('clear')">Clear Logs</button>
        <button type="button" class="cursor-pointer" aria-label="Hide logs" @click="$emit('close')"><X :size="14" /></button>
      </span>
    </div>
    <div ref="body" class="logs-panel-body">
      <EmptyState v-if="!logs.length" :icon="ScrollText" title="No activity yet" text="Open, save, or manage a component to see activity here." />
      <div v-for="log in logs" :key="log.id" class="log-row" :class="`log-row-${log.kind.toLowerCase()}`" :title="log.message">
        <span class="log-kind">{{ log.kind }}</span>
        <span class="log-message"><b class="mono">{{ log.component }}</b> · {{ log.category }} · {{ log.message }}</span>
        <span class="hint">{{ new Date(log.timestamp).toLocaleTimeString() }}</span>
      </div>
    </div>
  </div>
</template>
