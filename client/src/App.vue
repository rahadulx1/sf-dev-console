<script setup lang="ts">
import { Cloud } from '@lucide/vue';
import { computed, watch } from 'vue';
import AppToast from '@/components/AppToast.vue';
import LoadingState from '@/components/LoadingState.vue';
import { useResource } from '@/composables/useResource';
import AppShell from '@/layouts/AppShell.vue';
import { api } from '@/lib/api';
import { type Org, type SystemStatus } from '@/lib/types';
import SetupScreen from '@/modules/setup/SetupScreen.vue';
import { useOrgStore } from '@/stores/org';
import { useThemeStore } from '@/stores/theme';

useThemeStore();
const store = useOrgStore();

const status = useResource<SystemStatus>('system:status', (signal) => api('/system/status', { signal }), { ttl: 60_000 });
const orgList = useResource<{ orgs: Org[]; selectedOrg?: string }>(
  'system:orgs',
  (signal) => api<{ orgs: Org[]; selectedOrg?: string }>('/orgs', { signal }).catch(() => ({ orgs: [] })),
  { ttl: 30_000 },
);
watch(orgList.data, (data) => data && store.setOrgs(data.orgs, data.selectedOrg), { immediate: true });

const connecting = computed(() => status.pending.value || orgList.pending.value);
const ready = computed(() => !!status.data.value?.cli.installed && !!store.org);

function retry() {
  status.refresh();
  orgList.refresh();
}
const continueAs = (org: Org) => void store.selectOrg(org);
</script>

<template>
  <div v-if="connecting" class="m-auto flex flex-col items-center gap-2">
    <Cloud :size="32" aria-hidden="true" />
    <h1 class="text-[length:var(--text-xl)]">SF Dev Console</h1>
    <LoadingState label="Connecting to your local Salesforce environment…" />
  </div>
  <SetupScreen
    v-else-if="!ready"
    :status="status.data.value"
    :orgs="store.orgs"
    :error="status.error.value?.message || orgList.error.value?.message"
    @retry="retry"
    @continue="continueAs"
  />
  <AppShell v-else />
  <AppToast />
</template>
