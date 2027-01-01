<script setup lang="ts">
import { RefreshCw } from '@lucide/vue';
import Button from 'primevue/button';
import { computed } from 'vue';
import { useTicker } from '@/composables/useTicker';
import { relativeTime } from '@/lib/format';

/**
 * Shows how old cached data is and offers a refresh. Every cached view carries one, so
 * "fast because cached" never becomes "silently out of date".
 */
const props = defineProps<{ updatedAt: number; refreshing?: boolean }>();
defineEmits<{ refresh: [] }>();

const tick = useTicker(15_000, () => props.updatedAt > 0);
const text = computed(() => {
  void tick.value;
  if (!props.updatedAt) return props.refreshing ? 'Loading…' : 'Not loaded';
  return `Loaded ${relativeTime(props.updatedAt)} · ${props.refreshing ? 'refreshing…' : 'cached'}`;
});
</script>

<template>
  <div class="flex items-center gap-1">
    <span class="hint text-[0.8125rem]">{{ text }}</span>
    <Button severity="secondary" text :loading="refreshing" title="Re-run this query against the org" @click="$emit('refresh')">
      <RefreshCw :size="15" aria-hidden="true" /> Refresh
    </Button>
  </div>
</template>
