<script setup lang="ts">
import { ExternalLink } from '@lucide/vue';
import Button from 'primevue/button';
import AppCallout from '@/components/AppCallout.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import StaleBar from '@/components/StaleBar.vue';
import { useNotify } from '@/composables/useNotify';
import { orgKey, useResource } from '@/composables/useResource';
import { api, orgPath } from '@/lib/api';
import { humanize } from '@/lib/format';
import { useOrgStore } from '@/stores/org';

const store = useOrgStore();
const notify = useNotify();
const info = useResource<Record<string, unknown>>(
  () => orgKey(store.orgId, 'info'),
  (signal) => api(`${orgPath(store.orgId)}/info`, { signal }),
  { ttl: 60_000 },
);

async function open() {
  const org = store.orgId;
  try {
    await api(`${orgPath(org)}/open`, { method: 'POST' });
    notify.success('Opening Salesforce', org);
  } catch (error) {
    notify.error(error);
  }
}
</script>

<template>
  <PanelCard title="Organization details" description="Safe, non-sensitive information reported by Salesforce CLI.">
    <template #actions>
      <StaleBar :updated-at="info.updatedAt.value" :refreshing="info.loading.value" @refresh="info.refresh" />
      <Button @click="open"><ExternalLink :size="16" aria-hidden="true" /> Open Salesforce</Button>
    </template>
    <LoadingState v-if="info.pending.value" label="Loading org details…" />
    <AppCallout v-else-if="info.error.value" tone="danger" title="Could not read org details">{{ info.error.value.message }}</AppCallout>
    <dl v-else class="facts">
      <template v-for="(value, key) in info.data.value" :key="key">
        <dt>{{ humanize(String(key)) }}</dt>
        <dd class="mono">{{ String(value || '—') }}</dd>
      </template>
    </dl>
  </PanelCard>
  <AppCallout tone="accent" title="Credentials stay in the CLI">
    Verbose org output and SFDX authorization URLs are never requested, so refresh tokens cannot reach this interface.
  </AppCallout>
</template>
