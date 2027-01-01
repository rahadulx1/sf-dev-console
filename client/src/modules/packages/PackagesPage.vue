<script setup lang="ts">
import PageActions from '@/components/PageActions.vue';
import { Package } from '@lucide/vue';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import { computed, ref } from 'vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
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
const packages = useResource<{ packages: any[] }>(
  () => orgKey(store.orgId, 'packages'),
  (signal) => api(`${orgPath(store.orgId)}/packages`, { signal }),
  { ttl: 300_000 },
);
const items = computed(() => (Array.isArray(packages.data.value?.packages) ? packages.data.value!.packages : []));
const shown = computed(() =>
  fuzzySearch(items.value, query.value, (item) => [
    item.SubscriberPackageName ?? '',
    item.SubscriberPackageNamespace ?? '',
    item.SubscriberPackageVersionName ?? '',
  ]),
);
</script>

<template>
  <PageActions>
    <span class="badge">{{ items.length }} packages</span>
    <StaleBar :updated-at="packages.updatedAt.value" :refreshing="packages.loading.value" @refresh="packages.refresh" />
  </PageActions>

  <LoadingState v-if="packages.pending.value" label="Loading packages…" />
  <p v-else-if="packages.error.value && !items.length" class="error-text" role="alert">{{ errorMessage(packages.error.value) }}</p>
  <template v-else-if="items.length">
    <SearchInput v-model="search" placeholder="Filter packages…" class="max-w-md" />
    <div class="card">
      <DataTable v-if="shown.length" :value="shown" scrollable removable-sort>
        <Column header="Package" field="SubscriberPackageName" sortable>
          <template #body="{ data }"><b>{{ data.SubscriberPackageName || data.SubscriberPackageNamespace || 'Package' }}</b></template>
        </Column>
        <Column header="Namespace" field="SubscriberPackageNamespace" sortable>
          <template #body="{ data }"><span class="mono">{{ data.SubscriberPackageNamespace || '—' }}</span></template>
        </Column>
        <Column header="Version">
          <template #body="{ data }">{{ data.SubscriberPackageVersionName || data.SubscriberPackageVersionNumber || '—' }}</template>
        </Column>
        <Column header="Package ID">
          <template #body="{ data }"><span class="mono">{{ data.SubscriberPackageId || '—' }}</span></template>
        </Column>
      </DataTable>
      <EmptyState v-else :icon="Package" title="No matching packages" text="Clear or change the current filter." />
    </div>
  </template>
  <div v-else class="card"><EmptyState :icon="Package" title="No installed packages" text="This org did not return any package installations." /></div>
</template>
