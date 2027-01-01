<script setup lang="ts">
import { FileArchive, History } from '@lucide/vue';
import { computed, watch } from 'vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import StaleBar from '@/components/StaleBar.vue';
import StatusRow from '@/components/StatusRow.vue';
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
  <PanelCard title="Metadata retrievals" description="Jobs and downloadable output stored in your device workspace.">
    <template #actions>
      <span class="badge">{{ items.length }} jobs</span>
      <StaleBar :updated-at="retrievals.updatedAt.value" :refreshing="retrievals.loading.value" @refresh="retrievals.refresh" />
    </template>
    <LoadingState v-if="retrievals.pending.value" label="Loading retrieval history…" />
    <div v-else-if="items.length">
      <StatusRow v-for="item in items" :key="item.id" :state="item.status">
        <b class="block">{{ item.orgLabel }} metadata</b>
        <small class="hint">
          {{ dateTime(item.createdAt) }} · {{ item.componentCount }} selections{{ item.status === 'running' ? ` · running ${since(item.createdAt)}` : '' }}
        </small>
        <small v-if="item.error" class="error-text block">{{ item.error }}</small>
        <template #end>
          <span class="badge" :class="item.status === 'success' ? 'badge-success' : item.status === 'failed' ? 'badge-danger' : 'badge-accent'">
            {{ item.status }}
          </span>
          <a v-if="item.status === 'success'" class="link flex items-center gap-1 whitespace-nowrap" :href="`/api/retrievals/${item.id}/download`">
            <FileArchive :size="15" aria-hidden="true" /> Download ZIP
          </a>
        </template>
      </StatusRow>
    </div>
    <EmptyState v-else :icon="History" title="No retrievals yet" text="Metadata retrieval jobs you start will appear here." />
  </PanelCard>
</template>
