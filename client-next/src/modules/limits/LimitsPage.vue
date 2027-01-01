<script setup lang="ts">
import { Gauge } from '@lucide/vue';
import { computed, ref } from 'vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import SearchInput from '@/components/SearchInput.vue';
import StaleBar from '@/components/StaleBar.vue';
import { useDebounced } from '@/composables/useDebounced';
import { orgKey, useResource } from '@/composables/useResource';
import { api, errorMessage, orgPath } from '@/lib/api';
import { fuzzySearch } from '@/lib/fuzzy';
import { useOrgStore } from '@/stores/org';

const store = useOrgStore();
const search = ref('');
const query = useDebounced(search);
const limits = useResource(
  () => orgKey(store.orgId, 'limits'),
  (signal) => api(`${orgPath(store.orgId)}/limits`, { signal }),
  { ttl: 30_000 },
);

/** The CLI returns either an array or a keyed object depending on version. */
function normalize(payload: unknown) {
  const rows = Array.isArray(payload)
    ? payload
    : Object.entries((payload as Record<string, any>) || {}).map(([name, value]) => ({ name, ...value }));
  return rows.map((row: any) => {
    const max = Number(row.max ?? row.Max ?? 0);
    const remaining = Number(row.remaining ?? row.Remaining ?? 0);
    const used = Math.max(0, max - remaining);
    return { name: String(row.name ?? row.Name ?? 'Limit'), max, remaining, used, ratio: max > 0 ? used / max : 0 };
  });
}

const rows = computed(() => normalize(limits.data.value));
const shown = computed(() => fuzzySearch(rows.value, query.value, (row) => row.name));
const tone = (ratio: number) => (ratio > 0.9 ? 'badge-danger' : ratio > 0.7 ? 'badge-warning' : '');
</script>

<template>
  <PanelCard title="Org consumption" description="Current limits and remaining capacity reported by Salesforce.">
    <template #actions>
      <span class="badge">{{ rows.length }} limits</span>
      <StaleBar :updated-at="limits.updatedAt.value" :refreshing="limits.loading.value" @refresh="limits.refresh" />
    </template>
    <LoadingState v-if="limits.pending.value" label="Loading API limits…" />
    <p v-else-if="limits.error.value && !rows.length" class="error-text" role="alert">{{ errorMessage(limits.error.value) }}</p>
    <template v-else-if="rows.length">
      <SearchInput v-model="search" placeholder="Filter limits…" />
      <div class="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
        <div v-for="limit in shown" :key="limit.name" class="rounded-lg border border-line p-3">
          <div class="flex items-center justify-between gap-2">
            <b class="truncate" :title="limit.name">{{ limit.name }}</b>
            <span class="badge" :class="tone(limit.ratio)">{{ Math.round(limit.ratio * 100) }}%</span>
          </div>
          <progress class="meter" :max="Math.max(1, limit.max)" :value="limit.used" :aria-label="limit.name" />
          <small class="hint">{{ limit.remaining.toLocaleString() }} remaining of {{ limit.max.toLocaleString() }}</small>
        </div>
      </div>
      <EmptyState v-if="!shown.length" :icon="Gauge" title="No matching limits" />
    </template>
    <EmptyState v-else :icon="Gauge" title="No limits reported" text="Salesforce did not return limit information for this org." />
  </PanelCard>
</template>
