<script setup lang="ts">
import { Download, Search, Workflow } from '@lucide/vue';
import Button from 'primevue/button';
import Dialog from 'primevue/dialog';
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import SearchInput from '@/components/SearchInput.vue';
import { useNotify } from '@/composables/useNotify';
import { invalidate, orgKey, useResource } from '@/composables/useResource';
import { api, orgPath } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useOrgStore } from '@/stores/org';

interface FlowVersion {
  id: string;
  developerName: string;
  label: string;
  version: number;
  status: string;
  processType: string;
  lastModifiedDate: string;
}

const store = useOrgStore();
const notify = useNotify();
const router = useRouter();
const open = ref(false);
const search = ref('');
const selectedId = ref('');
const exporting = ref(false);
watch(() => store.orgId, () => (selectedId.value = ''));

const versions = useResource<{ flows: FlowVersion[] }>(
  () => (open.value ? orgKey(store.orgId, 'flow-versions') : null),
  (signal) => api(`${orgPath(store.orgId)}/flows`, { signal }),
  { ttl: 120_000 },
);

const groups = computed(() => {
  const query = search.value.trim().toLowerCase();
  const byName = new Map<string, FlowVersion[]>();
  for (const version of versions.data.value?.flows ?? []) {
    if (query && !`${version.label} ${version.developerName} ${version.status} ${version.version}`.toLowerCase().includes(query)) continue;
    byName.set(version.developerName, [...(byName.get(version.developerName) ?? []), version]);
  }
  return [...byName.entries()].sort((a, b) => (a[1][0]?.label || a[0]).localeCompare(b[1][0]?.label || b[0]));
});
const selected = computed(() => (versions.data.value?.flows ?? []).find((flow) => flow.id === selectedId.value));

function close() {
  if (!exporting.value) open.value = false;
}

async function exportVersion() {
  const flow = selected.value;
  if (!flow || exporting.value) return;
  exporting.value = true;
  try {
    await api('/retrievals', {
      method: 'POST',
      body: JSON.stringify({
        org: store.orgId,
        orgLabel: `${flow.label} v${flow.version}`,
        selections: [{ type: 'Flow', members: [`${flow.developerName}-${flow.version}`] }],
        apiVersion: '65.0',
        downloadName: `${flow.developerName}-v${flow.version}.zip`,
      }),
    });
    invalidate('jobs:retrievals');
    open.value = false;
    notify.success('Flow export started', `${flow.label} · version ${flow.version}`, {
      label: 'Track and download',
      run: () => void router.push('/history'),
    });
  } catch (error) {
    notify.error(error);
  } finally {
    exporting.value = false;
  }
}
</script>

<template>
  <button type="button" class="tile" @click="open = true">
    <Workflow :size="18" aria-hidden="true" />
    <span><b>Flow export</b><small>Download a specific version</small></span>
  </button>

  <Dialog
    :visible="open"
    modal
    header="Export a Flow version"
    :style="{ width: '46rem' }"
    :breakpoints="{ '800px': '94vw' }"
    :closable="!exporting"
    :close-on-escape="!exporting"
    @update:visible="close"
  >
    <div class="flex flex-col gap-3">
      <p class="hint">Choose an exact saved Flow version. The ZIP will be available in Retrieval history when Salesforce finishes the export.</p>
      <SearchInput v-model="search" placeholder="Search flows, API names, versions, or status…" />
      <LoadingState v-if="versions.pending.value" label="Loading Flow versions…" />
      <EmptyState v-else-if="versions.error.value" :icon="Search" title="Could not load Flow versions" :text="versions.error.value.message" />
      <template v-else-if="groups.length">
        <section v-for="[developerName, items] in groups" :key="developerName">
          <div class="flex items-center justify-between gap-2">
            <div><b class="block">{{ items[0]?.label || developerName }}</b><small class="mono hint">{{ developerName }}</small></div>
            <span class="badge">{{ items.length }} version{{ items.length === 1 ? '' : 's' }}</span>
          </div>
          <label v-for="item in items" :key="item.id" class="row-item cursor-pointer">
            <input v-model="selectedId" type="radio" name="flow-version" :value="item.id" />
            <b>Version {{ item.version }}</b>
            <span class="badge" :class="{ 'badge-success': item.status === 'Active' }">{{ item.status }}</span>
            <span>{{ item.processType }}</span>
            <small class="hint ml-auto">{{ dateTime(item.lastModifiedDate) }}</small>
          </label>
        </section>
      </template>
      <EmptyState
        v-else
        :icon="Workflow"
        title="No Flow versions found"
        :text="search ? 'Try a different search.' : 'This org has no Flow versions available to export.'"
      />
    </div>
    <template #footer>
      <Button label="Cancel" severity="secondary" :disabled="exporting" @click="close" />
      <Button :disabled="!selected" :loading="exporting" @click="exportVersion">
        <Download :size="16" aria-hidden="true" /> Export selected version
      </Button>
    </template>
  </Dialog>
</template>
