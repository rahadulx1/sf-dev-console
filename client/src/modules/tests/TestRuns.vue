<script setup lang="ts">
import { computed, onScopeDispose, watch } from 'vue';
import PanelCard from '@/components/PanelCard.vue';
import StaleBar from '@/components/StaleBar.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { orgKey, useResource } from '@/composables/useResource';
import { api, errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useOrgStore } from '@/stores/org';

interface TestRun {
  id: string;
  status: string;
  active: boolean;
  user: string;
  startedAt: string | null;
  classes: { done: number; total: number };
  methods: { done: number; total: number; failed: number };
}

const ACTIVE_MS = 5_000;
const IDLE_MS = 30_000;
const FINISHED_SHOWN = 5;

const emit = defineEmits<{ active: [boolean] }>();
const store = useOrgStore();
const resource = useResource(
  () => (store.orgId ? orgKey(store.orgId, 'testRuns') : null),
  (signal) => api<{ runs: TestRun[] }>(`/tests/runs?org=${encodeURIComponent(store.orgId)}`, { signal }),
);

const runs = computed(() => {
  const all = resource.data.value?.runs ?? [];
  return [...all.filter((run) => run.active), ...all.filter((run) => !run.active).slice(0, FINISHED_SHOWN)];
});
const active = computed(() => runs.value.some((run) => run.active));
watch(active, (value) => emit('active', value), { immediate: true });

// The next check is timed from the end of the last, so a slow org is never asked twice at once.
let timer: ReturnType<typeof setTimeout> | undefined;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => (document.hidden ? schedule() : resource.refresh()), active.value ? ACTIVE_MS : IDLE_MS);
}
watch(
  () => resource.loading.value,
  (loading) => (loading ? clearTimeout(timer) : schedule()),
  { immediate: true },
);
onScopeDispose(() => clearTimeout(timer));

const outcome = (run: TestRun) => {
  const passed = `${run.methods.done - run.methods.failed} passed · ${run.methods.failed} failed`;
  return run.active ? `${passed} · ${Math.max(0, run.methods.total - run.methods.done)} remaining` : passed;
};
</script>

<template>
  <PanelCard title="Test runs in this org" description="Includes runs started outside this app." aria-label="Test runs in this org">
    <template #actions>
      <StaleBar :updated-at="resource.updatedAt.value" :refreshing="resource.loading.value" @refresh="resource.refresh" />
    </template>
    <p v-if="resource.error.value" class="error-text" role="alert">{{ errorMessage(resource.error.value) }}</p>
    <p v-else-if="resource.pending.value" class="hint">Checking for test runs…</p>
    <p v-else-if="!runs.length" class="hint">No test runs recorded in this org.</p>
    <ul v-if="runs.length" class="flex flex-col divide-y divide-line">
      <li v-for="run in runs" :key="run.id" class="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
        <div class="flex flex-wrap items-center gap-2">
          <StatusBadge :status="run.status" />
          <b>{{ run.user }}</b>
          <span class="hint">started {{ dateTime(run.startedAt ?? undefined) }}</span>
          <span class="ml-auto">{{ run.classes.done }} / {{ run.classes.total }} classes</span>
        </div>
        <progress v-if="run.active" class="meter" :value="run.methods.done" :max="run.methods.total || 1" :aria-label="`Progress of the run by ${run.user}`"></progress>
        <span class="hint">{{ outcome(run) }}</span>
      </li>
    </ul>
  </PanelCard>
</template>
