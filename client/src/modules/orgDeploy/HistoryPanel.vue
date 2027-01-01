<script setup lang="ts">
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import OrgDirection from '@/components/OrgDirection.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { History } from '@lucide/vue';
import { computed } from 'vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import StaleBar from '@/components/StaleBar.vue';
import { useResource } from '@/composables/useResource';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import type { OrgDeployRecord } from '@/lib/types';

const history = useResource<{ orgDeploys: OrgDeployRecord[] }>('org-deploy:history', (signal) => api('/org-deploy/history', { signal }), { ttl: 5000 });
const items = computed(() => history.data.value?.orgDeploys ?? []);
</script>

<template>
  <PanelCard title="Recorded on this device" description="Org-to-org validations and deployments run from this tool. Not Salesforce's own deployment history.">
    <template #actions>
      <span class="badge">{{ items.length }} runs</span>
      <StaleBar :updated-at="history.updatedAt.value" :refreshing="history.loading.value" @refresh="history.refresh()" />
    </template>
    <LoadingState v-if="history.pending.value" label="Loading local history…" />
    <p v-else-if="history.error.value && !history.data.value" class="error-text">{{ history.error.value.message }}</p>
    <DataTable v-else-if="items.length" :value="items" data-key="id" scrollable removable-sort>
      <Column header="Orgs">
        <template #body="{ data }"><OrgDirection :source="data.sourceOrg" :target="data.targetOrg" /></template>
      </Column>
      <Column header="Mode" field="mode" sortable>
        <template #body="{ data }"><span class="badge" :class="data.mode === 'deploy' ? 'badge-danger' : 'badge-accent'">{{ data.mode }}</span></template>
      </Column>
      <Column header="Status" field="status" sortable>
        <template #body="{ data }"><StatusBadge :status="data.status" /></template>
      </Column>
      <Column header="Components">
        <template #body="{ data }">{{ data.componentCount }} · {{ data.types.join(', ') || 'no types' }}</template>
      </Column>
      <Column header="Started" field="createdAt" sortable>
        <template #body="{ data }">{{ dateTime(data.createdAt) }}</template>
      </Column>
    </DataTable>
    <EmptyState v-else :icon="History" title="No runs yet" text="Validations and deployments you run here will be recorded on this device." />
  </PanelCard>
</template>
