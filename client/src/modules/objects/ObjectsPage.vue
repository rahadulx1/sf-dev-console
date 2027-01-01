<script setup lang="ts">
import { Database, Download, Gauge } from '@lucide/vue';
import Button from 'primevue/button';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import SearchInput from '@/components/SearchInput.vue';
import StaleBar from '@/components/StaleBar.vue';
import VirtualList from '@/components/VirtualList.vue';
import { useDebounced } from '@/composables/useDebounced';
import { useNotify } from '@/composables/useNotify';
import { orgKey, useResource } from '@/composables/useResource';
import { api, orgPath } from '@/lib/api';
import { downloadCsv } from '@/lib/format';
import { fuzzyStrings } from '@/lib/fuzzy';
import type { SalesforceField } from '@/lib/types';
import { useOrgStore } from '@/stores/org';

const MAX_COUNT_OBJECTS = 25;

const store = useOrgStore();
const notify = useNotify();
const route = useRoute();
const router = useRouter();
const selectedObject = computed(() => (route.params.params as string[] | undefined)?.[0] ?? '');
const search = ref('');
const query = useDebounced(search);
const chosen = ref<string[]>([]);
const counts = ref<{ object: string; count: number }[]>([]);
const counting = ref(false);

// Ticks and counts belong to one org.
watch(
  () => store.orgId,
  () => {
    chosen.value = [];
    counts.value = [];
  },
);

const objects = useResource<{ objects: string[] }>(
  () => orgKey(store.orgId, 'objects', 'all'),
  (signal) => api(`${orgPath(store.orgId)}/objects?category=all`, { signal }),
  { ttl: 600_000 },
);
const describe = useResource<{ describe: any }>(
  () => (selectedObject.value ? orgKey(store.orgId, 'describe', selectedObject.value) : null),
  (signal) => api(`${orgPath(store.orgId)}/objects/${encodeURIComponent(selectedObject.value)}`, { signal }),
  { ttl: 600_000 },
);

const names = computed(() => (Array.isArray(objects.data.value?.objects) ? objects.data.value!.objects : []));
const shown = computed(() => fuzzyStrings(names.value, query.value));
const fields = computed<SalesforceField[]>(() => describe.data.value?.describe?.fields ?? []);

const show = (name?: string) => router.push(name ? `/objects/${encodeURIComponent(name)}` : '/objects');

function toggle(name: string) {
  if (chosen.value.includes(name)) chosen.value = chosen.value.filter((value) => value !== name);
  else if (chosen.value.length < MAX_COUNT_OBJECTS) chosen.value = [...chosen.value, name];
}

async function count() {
  if (counting.value) return;
  const org = store.orgId;
  counting.value = true;
  try {
    const response = await api<{ counts: { object: string; count: number }[] }>('/data/record-counts', {
      method: 'POST',
      body: JSON.stringify({ org, objects: chosen.value }),
    });
    if (org !== store.orgId) return;
    counts.value = [...response.counts].sort((a, b) => b.count - a.count);
    void show();
  } catch (error) {
    notify.error(error);
  } finally {
    counting.value = false;
  }
}

const properties = (field: SalesforceField) =>
  [field.createable && 'Create', field.updateable && 'Update', field.nillable && 'Nullable'].filter(Boolean).join(' · ') || '—';
</script>

<template>
  <div class="grid items-start gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
    <PanelCard title="Salesforce objects" description="Standard and custom objects in this org.">
      <template #actions>
        <span class="badge">{{ names.length }}</span>
        <StaleBar :updated-at="objects.updatedAt.value" :refreshing="objects.loading.value" @refresh="objects.refresh" />
      </template>
      <SearchInput v-model="search" placeholder="Search objects…" />
      <LoadingState v-if="objects.pending.value" label="Loading object catalog…" />
      <VirtualList v-else :items="shown" :item-height="30" :height="520">
        <template #default="{ item }">
          <div :key="item" class="object-row" :class="{ 'is-active': selectedObject === item }">
            <input
              type="checkbox"
              :checked="chosen.includes(item)"
              :disabled="!chosen.includes(item) && chosen.length >= MAX_COUNT_OBJECTS"
              :aria-label="`Select ${item} for counting`"
              @change="toggle(item)"
            />
            <button type="button" class="mono" @click="show(item)">{{ item }}</button>
          </div>
        </template>
        <template #empty><EmptyState title="No matching objects" text="Try a shorter or different search." /></template>
      </VirtualList>
      <Button :disabled="!chosen.length" :loading="counting" @click="count">
        <Gauge :size="16" aria-hidden="true" /> Count selected records ({{ chosen.length }}/{{ MAX_COUNT_OBJECTS }})
      </Button>
    </PanelCard>

    <PanelCard
      v-if="selectedObject"
      :title="describe.data.value?.describe?.label || selectedObject"
      :description="`${selectedObject} · ${fields.length} fields`"
    >
      <template #actions>
        <span v-if="describe.data.value?.describe" class="badge" :class="{ 'badge-accent': describe.data.value.describe.custom }">
          {{ describe.data.value.describe.custom ? 'Custom' : 'Standard' }}
        </span>
        <StaleBar :updated-at="describe.updatedAt.value" :refreshing="describe.loading.value" @refresh="describe.refresh" />
        <Button severity="secondary" label="Close" @click="show()" />
      </template>
      <LoadingState v-if="describe.pending.value" :label="`Describing ${selectedObject}…`" />
      <EmptyState v-else-if="describe.error.value" :icon="Database" title="Could not describe object" :text="describe.error.value.message" />
      <div v-else class="table-scroll">
        <table class="plain-table">
          <thead><tr><th>Field</th><th>Type</th><th>Properties</th></tr></thead>
          <tbody>
            <tr v-for="field in fields" :key="field.name">
              <td><b class="block">{{ field.label || field.name }}</b><small class="hint">{{ field.name }}</small></td>
              <td class="mono">{{ field.type }}</td>
              <td>{{ properties(field) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </PanelCard>

    <PanelCard v-else-if="counts.length" title="Record counts" description="Live aggregate counts from the selected org.">
      <template #actions>
        <Button severity="secondary" @click="downloadCsv(counts, 'salesforce-record-counts.csv')">
          <Download :size="16" aria-hidden="true" /> Export CSV
        </Button>
      </template>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
        <div v-for="entry in counts" :key="entry.object" class="rounded-lg border border-line p-3">
          <span class="mono hint block truncate">{{ entry.object }}</span>
          <b class="text-[length:var(--text-xl)]">{{ Number(entry.count).toLocaleString() }}</b>
        </div>
      </div>
    </PanelCard>

    <section v-else class="card">
      <EmptyState
        :icon="Database"
        title="Select an object"
        :text="`Open an object to inspect its fields, or tick up to ${MAX_COUNT_OBJECTS} objects and count their records.`"
      />
    </section>
  </div>
</template>
