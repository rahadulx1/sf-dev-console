<script setup lang="ts">
import { Ban, CircleCheck, CircleX, Clock, LoaderCircle } from '@lucide/vue';
import { computed } from 'vue';
import { humanize } from '@/lib/format';

/** An outcome as icon and word, so it never depends on colour alone. */
const props = defineProps<{ status: string }>();
const look = computed(() => {
  const status = props.status.toLowerCase();
  if (status.startsWith('succe')) return { icon: CircleCheck, tone: 'badge-success', label: 'Succeeded' };
  // An Apex test run's own words; its failures are counted separately.
  if (status === 'completed') return { icon: CircleCheck, tone: 'badge-success', label: 'Completed' };
  if (status === 'aborted') return { icon: Ban, tone: '', label: 'Aborted' };
  if (status.startsWith('fail')) return { icon: CircleX, tone: 'badge-danger', label: 'Failed' };
  if (/running|progress/.test(status)) return { icon: LoaderCircle, tone: 'badge-accent', label: 'Running' };
  if (status.startsWith('cancel')) return { icon: Ban, tone: '', label: 'Canceled' };
  return { icon: Clock, tone: 'badge-accent', label: humanize(props.status) };
});
</script>

<template>
  <span class="badge" :class="look.tone">
    <component :is="look.icon" :size="13" :class="{ 'animate-spin': look.label === 'Running' }" aria-hidden="true" />
    {{ look.label }}
  </span>
</template>
