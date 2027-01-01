<script setup lang="ts">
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
const tone = (status: string) => (status === 'succeeded' ? 'badge-success' : status === 'failed' ? 'badge-danger' : 'badge-accent');
</script>

<template>
  <PanelCard title="Recorded on this device" description="Org-to-org validations and deployments run from this tool. Not Salesforce's own deployment history.">
    <template #actions>
      <span class="badge">{{ items.length }} runs</span>
      <StaleBar :updated-at="history.updatedAt.value" :refreshing="history.loading.value" @refresh="history.refresh()" />
    </template>
    <LoadingState v-if="history.pending.value" label="Loading local history…" />
    <p v-else-if="history.error.value && !history.data.value" class="error-text">{{ history.error.value.message }}</p>
    <div v-else-if="items.length">
      <div v-for="item in items" :key="item.id" class="row-item">
        <div class="min-w-0 flex-1">
          <b class="block">{{ item.sourceOrg }} → {{ item.targetOrg }}</b>
          <small class="hint">{{ dateTime(item.createdAt) }} · {{ item.componentCount }} components · {{ item.types.join(', ') || 'no types' }}</small>
        </div>
        <span class="badge" :class="item.mode === 'deploy' ? 'badge-danger' : 'badge-accent'">{{ item.mode }}</span>
        <span class="badge" :class="tone(item.status)">{{ item.status }}</span>
      </div>
    </div>
    <EmptyState v-else :icon="History" title="No runs yet" text="Validations and deployments you run here will be recorded on this device." />
  </PanelCard>
</template>
