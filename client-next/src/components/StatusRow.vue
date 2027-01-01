<script setup lang="ts">
import { Check, LoaderCircle, X } from '@lucide/vue';

/** One line of local history: an outcome mark, what happened, and whatever the caller adds. */
defineProps<{ state: 'success' | 'failed' | 'running' }>();
</script>

<template>
  <div class="row-item">
    <span class="badge shrink-0 !p-1.5" :class="state === 'success' ? 'badge-success' : state === 'failed' ? 'badge-danger' : 'badge-accent'">
      <component
        :is="state === 'running' ? LoaderCircle : state === 'success' ? Check : X"
        :size="14"
        :class="{ 'animate-spin': state === 'running' }"
        aria-hidden="true"
      />
    </span>
    <div class="min-w-0 flex-1"><slot /></div>
    <slot name="end" />
  </div>
</template>
