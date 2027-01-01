<script setup lang="ts">
import { ArrowRight } from '@lucide/vue';

defineProps<{ source: string; target: string }>();
</script>

<template>
  <span class="inline-flex flex-wrap items-center gap-2">
    <b>{{ source }}</b><ArrowRight :size="15" class="text-muted" aria-label="to" role="img" /><b>{{ target }}</b>
  </span>
</template>
