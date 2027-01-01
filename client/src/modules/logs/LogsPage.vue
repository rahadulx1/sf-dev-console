<script setup lang="ts">
import { ScrollText } from '@lucide/vue';
import Button from 'primevue/button';
import Dialog from 'primevue/dialog';
import { computed, ref, shallowRef, watch } from 'vue';
import AppPagination from '@/components/AppPagination.vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import SearchInput from '@/components/SearchInput.vue';
import StaleBar from '@/components/StaleBar.vue';
import { useDebounced } from '@/composables/useDebounced';
import { useNotify } from '@/composables/useNotify';
import { orgKey, useResource } from '@/composables/useResource';
import { api, errorMessage, orgPath } from '@/lib/api';
import { bytes, dateTime } from '@/lib/format';
import { fuzzySearch } from '@/lib/fuzzy';
import { useOrgStore } from '@/stores/org';

const store = useOrgStore();
const notify = useNotify();
const page = ref(1);
const size = ref(25);
const search = ref('');
const selected = shallowRef<{ id: string; body: unknown }>();
const loading = ref('');
const query = useDebounced(search);
watch(() => store.orgId, () => (selected.value = undefined));

const logs = useResource<{ logs: any[] }>(
  () => orgKey(store.orgId, 'logs'),
  (signal) => api(`${orgPath(store.orgId)}/logs`, { signal }),
  { ttl: 15_000 },
);
const items = computed(() => (Array.isArray(logs.data.value?.logs) ? logs.data.value!.logs : []));
const shown = computed(() =>
  fuzzySearch(items.value, query.value, (log) => [
    log.LogUser?.Name ?? log.LogUserName ?? '',
    log.Operation ?? '',
    log.Status ?? '',
    log.Request ?? '',
  ]),
);
const visible = computed(() => shown.value.slice((page.value - 1) * size.value, page.value * size.value));
const body = computed(() =>
  typeof selected.value?.body === 'string' ? selected.value.body : JSON.stringify(selected.value?.body, null, 2),
);

async function view(id: string) {
  const org = store.orgId;
  loading.value = id;
  try {
    const response = await api<{ log: unknown }>(`${orgPath(org)}/logs/${id}`);
    if (org === store.orgId) selected.value = { id, body: response.log };
  } catch (error) {
    notify.error(error);
  } finally {
    loading.value = '';
  }
}
const copy = () => void navigator.clipboard.writeText(body.value);
</script>

<template>
  <PanelCard title="Debug logs" description="Inspect Apex execution logs without leaving the console.">
    <template #actions>
      <span class="badge">{{ items.length }} logs</span>
      <StaleBar :updated-at="logs.updatedAt.value" :refreshing="logs.loading.value" @refresh="logs.refresh" />
    </template>
    <LoadingState v-if="logs.pending.value" label="Loading debug logs…" />
    <p v-else-if="logs.error.value && !items.length" class="error-text" role="alert">{{ errorMessage(logs.error.value) }}</p>
    <template v-else-if="items.length">
      <SearchInput v-model="search" placeholder="Filter by user, operation, or status…" />
      <div class="table-scroll">
        <table class="plain-table data-grid">
          <thead>
            <tr><th>User</th><th>Operation</th><th>Status</th><th>Started</th><th>Duration</th><th>Size</th><th><span class="sr-only">Open</span></th></tr>
          </thead>
          <tbody>
            <tr v-for="log in visible" :key="log.Id || log.id">
              <td>{{ log.LogUser?.Name || log.LogUserName || '—' }}</td>
              <td>{{ log.Operation || '—' }}</td>
              <td>{{ log.Status || '—' }}</td>
              <td class="mono">{{ dateTime(log.StartTime) }}</td>
              <td class="mono">{{ log.DurationMilliseconds ?? '—' }} ms</td>
              <td class="mono">{{ bytes(Number(log.LogLength ?? 0)) }}</td>
              <td><Button link class="!p-0" label="View" :loading="loading === (log.Id || log.id)" @click="view(log.Id || log.id)" /></td>
            </tr>
          </tbody>
        </table>
      </div>
      <AppPagination v-model:page="page" v-model:size="size" :total="shown.length" />
    </template>
    <EmptyState v-else :icon="ScrollText" title="No debug logs" text="No Apex logs are currently available in this org." />
  </PanelCard>

  <Dialog
    :visible="!!selected"
    modal
    :header="selected?.id"
    :style="{ width: '60rem' }"
    :breakpoints="{ '1000px': '94vw' }"
    @update:visible="selected = undefined"
  >
    <pre class="code-block">{{ body }}</pre>
    <template #footer><Button severity="secondary" label="Copy log" @click="copy" /></template>
  </Dialog>
</template>
