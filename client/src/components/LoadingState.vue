<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue';

withDefaults(defineProps<{ label?: string }>(), { label: 'Loading…' });
</script>

<template>
  <div class="hint flex items-center justify-center gap-2 px-4 py-8" role="status">
    <LoaderCircle :size="16" class="animate-spin" aria-hidden="true" />{{ label }}
  </div>
</template>
