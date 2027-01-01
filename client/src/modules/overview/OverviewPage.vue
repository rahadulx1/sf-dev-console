<script setup lang="ts">
import PageActions from '@/components/PageActions.vue';
import EnvBadge from '@/components/EnvBadge.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { Activity, Box, Code2, Database, ExternalLink, FileArchive, Gauge, Plus, Rocket, ScrollText, SearchCode, TestTube2 } from '@lucide/vue';
import Button from 'primevue/button';
import { computed, ref, type Component } from 'vue';
import AppCallout from '@/components/AppCallout.vue';
import AuthorizeOrgDialog from '@/components/AuthorizeOrgDialog.vue';
import EmptyState from '@/components/EmptyState.vue';
import PanelCard from '@/components/PanelCard.vue';
import StatusRow from '@/components/StatusRow.vue';
import { useNotify } from '@/composables/useNotify';
import { useResource } from '@/composables/useResource';
import { api, orgPath } from '@/lib/api';
import { dateTime } from '@/lib/format';
import type { ActivityRecord, RetrievalRecord } from '@/lib/types';
import { friendlyOperation } from '@/modules/activities/operations';
import type { PageKey } from '@/modules/pages';
import { useOrgStore } from '@/stores/org';
import UpdateCenter from './UpdateCenter.vue';

const SHORTCUTS: [Component, string, string, PageKey][] = [
  [Box, 'Browse metadata', 'Explore and retrieve org metadata', 'metadata'],
  [Database, 'Run a SOQL query', 'Query records with structured results', 'query'],
  [SearchCode, 'Inspect a record', 'View and safely edit record fields', 'inspector'],
  [Code2, 'Execute Apex', 'Run anonymous Apex safely', 'apex'],
  [TestTube2, 'Run Apex tests', 'Test classes and review coverage', 'tests'],
  [ScrollText, 'View debug logs', 'Inspect recent execution logs', 'logs'],
  [Gauge, 'Check org limits', 'Review API and platform capacity', 'limits'],
  [Rocket, 'Deploy metadata', 'Preview, validate, and deploy', 'deploy'],
];

const store = useOrgStore();
const notify = useNotify();
const authorizing = ref(false);

const activities = useResource<{ activities: ActivityRecord[] }>('local:activities', (signal) => api('/activities', { signal }), { ttl: 10_000 });
const retrievals = useResource<{ retrievals: RetrievalRecord[] }>('jobs:retrievals', (signal) => api('/retrievals', { signal }), { ttl: 10_000 });
const recentActivities = computed(() => (activities.data.value?.activities ?? []).slice(0, 6));
const recentRetrievals = computed(() => (retrievals.data.value?.retrievals ?? []).slice(0, 5));

const facts = computed(() => [
  ['User', store.org?.username],
  ['Environment', store.org?.isSandbox ? 'Sandbox' : 'Production'],
  ['Connection', store.org?.connectedStatus || 'Connected'],
  ['Components selected', store.selectedCount],
  ['Recent operations', activities.data.value?.activities.length ?? 0],
]);

async function openOrg() {
  // A tab opened after the network round-trip below would lose the click's user-gesture
  // and get popup-blocked, so a blank tab opens synchronously here and is redirected once
  // the CLI returns the org's authenticated frontdoor URL.
  const org = store.orgId;
  const tab = window.open('', '_blank');
  try {
    const response = await api<{ url: string }>(`${orgPath(org)}/open`, { method: 'POST' });
    if (tab) tab.location.href = response.url;
    else window.open(response.url, '_blank', 'noopener,noreferrer');
    notify.success('Opening Salesforce', org);
  } catch (error) {
    tab?.close();
    notify.error(error);
  }
}
</script>

<template>
  <PageActions>
    <Button severity="secondary" @click="authorizing = true"><Plus :size="16" aria-hidden="true" /> Authorize new org</Button>
    <Button @click="openOrg"><ExternalLink :size="16" aria-hidden="true" /> Open Salesforce</Button>
  </PageActions>

  <UpdateCenter />

  <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
    <div class="flex min-w-0 flex-col gap-4">
      <PanelCard title="Recent operations" description="Latest activity from this device.">
        <template #actions><RouterLink to="/activities" class="link">View all</RouterLink></template>
        <div v-if="recentActivities.length">
          <StatusRow v-for="item in recentActivities" :key="item.id" :state="item.statusCode < 400 ? 'success' : 'failed'">
            <b class="block">{{ friendlyOperation(item.operation) }}</b>
            <small class="hint">{{ dateTime(item.createdAt) }}</small>
            <template #end>
              <span class="badge" :class="item.statusCode < 400 ? 'badge-success' : 'badge-danger'">{{ item.statusCode }}</span>
            </template>
          </StatusRow>
        </div>
        <EmptyState v-else :icon="Activity" title="No operations yet" text="Your recent local activity will appear here." />
      </PanelCard>

      <PanelCard title="Recent retrievals" description="Metadata jobs and downloadable results.">
        <template #actions><RouterLink to="/history" class="link">View all</RouterLink></template>
        <div v-if="recentRetrievals.length">
          <StatusRow v-for="item in recentRetrievals" :key="item.id" :state="item.status">
            <b class="block">{{ item.orgLabel }} metadata</b>
            <small class="hint">{{ item.componentCount }} selections · {{ dateTime(item.createdAt) }}</small>
            <template #end><StatusBadge :status="item.status" /></template>
          </StatusRow>
        </div>
        <EmptyState v-else :icon="FileArchive" title="No retrievals yet" text="Retrieved metadata jobs will appear here." />
      </PanelCard>
    </div>

    <div class="flex min-w-0 flex-col gap-4">
      <PanelCard title="Org">
        <dl class="facts">
          <template v-for="[label, value] in facts" :key="String(label)">
            <dt>{{ label }}</dt>
            <dd>
              <EnvBadge v-if="label === 'Environment'" :sandbox="!!store.org?.isSandbox" />
              <b v-else :class="{ mono: label === 'User' }">{{ value }}</b>
            </dd>
          </template>
        </dl>
      </PanelCard>

      <PanelCard title="Go to">
        <div>
          <RouterLink v-for="[icon, title, text, page] in SHORTCUTS" :key="page" :to="`/${page}`" custom v-slot="{ navigate }">
            <button type="button" class="row-item w-full cursor-pointer text-left" @click="navigate">
              <component :is="icon" :size="19" class="shrink-0 text-[color:var(--color-link)]" aria-hidden="true" />
              <span class="min-w-0"><b class="block">{{ title }}</b><small class="hint">{{ text }}</small></span>
            </button>
          </RouterLink>
        </div>
      </PanelCard>
    </div>
  </div>

  <AppCallout tone="accent" title="Local by design">
    Authentication stays inside the Salesforce CLI. No access tokens reach the browser and no database is required.
  </AppCallout>

  <AuthorizeOrgDialog v-if="authorizing" @close="authorizing = false" />
</template>
