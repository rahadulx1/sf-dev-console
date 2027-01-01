<script setup lang="ts">
import { Check, FileArchive, LoaderCircle, Rocket, X } from '@lucide/vue';
import { computed, watch } from 'vue';
import { useResource } from '@/composables/useResource';
import { useTicker } from '@/composables/useTicker';
import { api } from '@/lib/api';
import { elapsed } from '@/lib/format';
import type { RetrievalRecord } from '@/lib/types';
import { useJobsStore } from '@/stores/jobs';

/** Live status for work that outlives the page that started it. Hidden when nothing runs. */
const POLL_MS = 3000;

const store = useJobsStore();
const retrievals = useResource<{ retrievals: RetrievalRecord[] }>('jobs:retrievals', (signal) => api('/retrievals', { signal }), { ttl: POLL_MS });
const running = computed(() => (retrievals.data.value?.retrievals ?? []).filter((record) => record.status === 'running'));
const runningDeploys = computed(() => store.jobs.filter((job) => job.status === 'running'));
const active = computed(() => running.value.length > 0 || runningDeploys.value.length > 0);
const tick = useTicker(1000, active);
const since = (start: string | number) => (tick.value, elapsed(start));

watch(
  () => running.value.length > 0,
  (polling, _was, onCleanup) => {
    if (!polling) return;
    const timer = setInterval(retrievals.refresh, POLL_MS);
    onCleanup(() => clearInterval(timer));
  },
  { immediate: true },
);

watch(
  () => runningDeploys.value.map((job) => job.id).join(),
  (ids, _was, onCleanup) => {
    if (!ids) return;
    const controller = new AbortController();
    const timer = setInterval(async () => {
      for (const job of runningDeploys.value) {
        try {
          const report = await api<any>(`/deploy/${encodeURIComponent(job.org)}/${job.id}`, { signal: controller.signal });
          const status = String(report?.status ?? report?.deployResult?.status ?? '');
          if (/succeeded/i.test(status)) store.updateDeploy(job.id, 'success', status);
          else if (/failed|canceled|cancelled/i.test(status)) store.updateDeploy(job.id, 'failed', status);
        } catch {
          // Transient polling failures are not worth surfacing; the page has a manual check.
        }
      }
    }, 5000);
    onCleanup(() => {
      controller.abort();
      clearInterval(timer);
    });
  },
  { immediate: true },
);
</script>

<template>
  <div v-if="store.jobs.length || running.length" class="flex flex-wrap items-center gap-3 border-t border-line bg-surface px-6 py-2 text-[0.8125rem]">
    <span class="flex items-center gap-1.5 font-semibold">
      <LoaderCircle :size="14" :class="{ 'animate-spin': active }" aria-hidden="true" /> Running
    </span>
    <RouterLink v-for="record in running" :key="record.id" to="/history" class="badge badge-accent" role="button" title="Open retrieval history">
      <FileArchive :size="13" aria-hidden="true" /> Retrieve <span class="mono">{{ record.orgLabel }}</span> {{ since(record.createdAt) }}
    </RouterLink>
    <span v-for="job in store.jobs" :key="job.id" class="badge badge-accent">
      <component :is="job.status === 'running' ? Rocket : job.status === 'success' ? Check : X" :size="13" aria-hidden="true" />
      {{ job.label }} <span class="mono">{{ job.id }}</span>
      {{ job.status === 'running' ? since(job.startedAt) : job.detail || job.status }}
      <button type="button" class="cursor-pointer" aria-label="Dismiss" @click="store.dismissDeploy(job.id)"><X :size="12" /></button>
    </span>
  </div>
</template>
