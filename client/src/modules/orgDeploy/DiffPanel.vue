<script setup lang="ts">
import { Check, ChevronLeft, ChevronRight, Maximize2, Minimize2 } from '@lucide/vue';
import Button from 'primevue/button';
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import LoadingState from '@/components/LoadingState.vue';
import { orgKey, useResource } from '@/composables/useResource';
import { api } from '@/lib/api';
import type { CompareResult, ComparisonRow, DiffResult } from '@/lib/types';
import { STATUS_BADGE, STATUS_LABEL } from './status';

const MonacoDiff = defineAsyncComponent({ loader: () => import('./MonacoDiff.vue'), loadingComponent: LoadingState });

const props = defineProps<{ compare: CompareResult; row?: ComparisonRow; position: number; total: number }>();
defineEmits<{ move: [direction: -1 | 1] }>();

const fullscreen = ref(false);
const fileIndex = ref(0);
const wanted = computed(() => !!props.row && props.row.status !== 'identical' && props.compare.targetAvailable);
const diff = useResource<DiffResult>(
  () => (wanted.value ? orgKey(props.compare.targetOrg, 'diff', props.compare.id, props.row!.key) : null),
  (signal) => api(`/org-deploy/${props.compare.id}/diff?key=${encodeURIComponent(props.row!.key)}`, { signal }),
);
watch(() => props.row?.key, () => (fileIndex.value = 0));

const files = computed(() => diff.data.value?.files ?? []);
const file = computed(() => files.value[fileIndex.value]);
</script>

<template>
  <section class="card" :class="{ 'fixed inset-4 z-50 flex flex-col': fullscreen }" @keydown.esc="fullscreen = false">
    <div class="card-head">
      <div class="min-w-0">
        <h3 class="truncate text-[length:var(--text-lg)]">{{ row?.fullName ?? 'Select a component' }}</h3>
        <p class="hint">{{ row?.type ?? 'Choose a row above to inspect it' }}</p>
      </div>
      <div class="flex items-center gap-1">
        <Button severity="secondary" text title="Previous component" aria-label="Previous component" :disabled="!total" @click="$emit('move', -1)"><ChevronLeft :size="16" /></Button>
        <span class="hint">{{ position }} / {{ total }}</span>
        <Button severity="secondary" text title="Next component" aria-label="Next component" :disabled="!total" @click="$emit('move', 1)"><ChevronRight :size="16" /></Button>
        <Button severity="secondary" text :title="fullscreen ? 'Exit full screen' : 'View full screen'" :aria-label="fullscreen ? 'Exit full screen' : 'View full screen'" @click="fullscreen = !fullscreen">
          <component :is="fullscreen ? Minimize2 : Maximize2" :size="16" />
        </Button>
        <span v-if="row" class="badge" :class="STATUS_BADGE[row.status]">{{ STATUS_LABEL[row.status] }}</span>
      </div>
    </div>

    <LoadingState v-if="wanted && diff.pending.value" label="Loading source and target…" />
    <p v-else-if="diff.error.value && wanted" class="error-text p-4">{{ diff.error.value.message }}</p>
    <p v-else-if="row?.status === 'identical'" class="hint flex items-center justify-center gap-2 p-8">
      <Check :size="16" aria-hidden="true" /> The source and target versions are identical.
    </p>
    <p v-else-if="file?.binary || file?.tooLarge" class="hint p-8 text-center">This file is binary or too large for an inline preview.</p>
    <template v-else-if="file && wanted">
      <div class="flex flex-wrap items-center gap-2 px-4 py-2">
        <template v-if="files.length > 1">
          <select v-model="fileIndex" class="text-input" aria-label="Compared file">
            <option v-for="(item, index) in files" :key="item.file" :value="index">{{ item.file }}</option>
          </select>
          <span class="hint">{{ fileIndex + 1 }} of {{ files.length }} files</span>
        </template>
        <span v-else class="mono">{{ file.file }}</span>
      </div>
      <div class="border-line grid grid-cols-2 border-y text-[0.8125rem]">
        <div class="px-4 py-1"><b>Target</b> · {{ compare.targetOrg }}<span v-if="file.targetText === undefined" class="hint"> · not in this org</span></div>
        <div class="px-4 py-1"><b>Source</b> · {{ compare.sourceOrg }}<span v-if="file.sourceText === undefined" class="hint"> · not in this org</span></div>
      </div>
      <div :class="fullscreen ? 'min-h-0 flex-1' : 'h-[420px]'">
        <MonacoDiff :path="file.file" :original="file.targetText ?? ''" :modified="file.sourceText ?? ''" />
      </div>
    </template>
    <p v-else class="hint p-8 text-center">Select a changed, new, or deleted component to preview its contents.</p>
  </section>
</template>
