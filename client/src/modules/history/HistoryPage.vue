<script setup lang="ts">
import PageActions from '@/components/PageActions.vue';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import StatusBadge from '@/components/StatusBadge.vue';
import { FileArchive, History } from '@lucide/vue';
import { computed, watch } from 'vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import StaleBar from '@/components/StaleBar.vue';
import { useResource } from '@/composables/useResource';
import { useTicker } from '@/composables/useTicker';
import { api } from '@/lib/api';
import { dateTime, elapsed } from '@/lib/format';
import type { RetrievalRecord } from '@/lib/types';

const POLL_MS = 3000;

const retrievals = useResource<{ retrievals: RetrievalRecord[] }>('jobs:retrievals', (signal) => api('/retrievals', { signal }), { ttl: POLL_MS });
const items = computed(() => retrievals.data.value?.retrievals ?? []);
const running = computed(() => items.value.some((item) => item.status === 'running'));
const tick = useTicker(1000, running);
const since = (start: string) => (tick.value, elapsed(start));

watch(
  running,
  (polling, _was, onCleanup) => {
    if (!polling) return;
    const timer = setInterval(retrievals.refresh, POLL_MS);
    onCleanup(() => clearInterval(timer));
  },
  { immediate: true },
);
</script>

<template>
  <PageActions>
    <span class="badge">{{ items.length }} jobs</span>
    <StaleBar :updated-at="retrievals.updatedAt.value" :refreshing="retrievals.loading.value" @refresh="retrievals.refresh" />
  </PageActions>

  <LoadingState v-if="retrievals.pending.value" label="Loading retrieval history…" />
  <div v-else class="card">
    <DataTable v-if="items.length" :value="items" data-key="id" scrollable removable-sort>
      <Column header="Org" field="orgLabel" sortable>
        <template #body="{ data }"><b>{{ data.orgLabel }}</b></template>
      </Column>
      <Column header="Status" field="status" sortable>
        <template #body="{ data }">
          <StatusBadge :status="data.status" />
          <small v-if="data.error" class="error-text mt-1 block">{{ data.error }}</small>
        </template>
      </Column>
      <Column header="Selections" field="componentCount" sortable>
        <template #body="{ data }"><span class="num">{{ data.componentCount }}</span></template>
      </Column>
      <Column header="Started" field="createdAt" sortable>
        <template #body="{ data }">
          {{ dateTime(data.createdAt) }}
          <small v-if="data.status === 'running'" class="hint block">running {{ since(data.createdAt) }}</small>
        </template>
      </Column>
      <Column>
        <template #header><span class="sr-only">Result</span></template>
        <template #body="{ data }">
          <a v-if="data.status === 'success'" class="link flex items-center gap-1 whitespace-nowrap" :href="`/api/retrievals/${data.id}/download`">
            <FileArchive :size="15" aria-hidden="true" /> Download ZIP
          </a>
        </template>
      </Column>
    </DataTable>
    <EmptyState v-else :icon="History" title="No retrievals yet" text="Metadata retrieval jobs you start will appear here." />
  </div>
</template>
