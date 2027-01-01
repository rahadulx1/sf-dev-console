<script setup lang="ts">
import { Braces, ChevronRight, Database, FileArchive, LayoutDashboard, PackageCheck, ShieldCheck, X, Zap } from '@lucide/vue';
import Button from 'primevue/button';
import Dialog from 'primevue/dialog';
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import SearchInput from '@/components/SearchInput.vue';
import StaleBar from '@/components/StaleBar.vue';
import VirtualList from '@/components/VirtualList.vue';
import { useDebounced } from '@/composables/useDebounced';
import { useNotify } from '@/composables/useNotify';
import { invalidate, orgKey, useResource } from '@/composables/useResource';
import { api, orgPath } from '@/lib/api';
import { fuzzyStrings } from '@/lib/fuzzy';
import { useOrgStore } from '@/stores/org';
import FlowExport from './FlowExport.vue';
import ManifestTools from './ManifestTools.vue';

const PRESETS = [
  { label: 'Apex', icon: Braces, types: ['ApexClass', 'ApexTrigger', 'ApexTestSuite'] },
  { label: 'Frontend', icon: LayoutDashboard, types: ['LightningComponentBundle', 'AuraDefinitionBundle', 'FlexiPage', 'StaticResource'] },
  { label: 'Objects', icon: Database, types: ['CustomObject', 'Layout', 'RecordType', 'CustomTab'] },
  { label: 'Automation', icon: Zap, types: ['Flow', 'Workflow', 'ApprovalProcess'] },
  { label: 'Security', icon: ShieldCheck, types: ['Profile', 'PermissionSet', 'PermissionSetGroup', 'CustomPermission'] },
];
const API_VERSION = '65.0';

const store = useOrgStore();
const notify = useNotify();
const router = useRouter();
const expanded = ref('');
const search = ref('');
const memberSearch = ref('');
const preview = ref('');
const retrieving = ref(false);
const query = useDebounced(search);
const memberQuery = useDebounced(memberSearch);
watch(() => store.orgId, () => (expanded.value = ''));

const types = useResource<{ types: { name: string }[] }>(
  () => orgKey(store.orgId, 'metadata-types'),
  (signal) => api(`${orgPath(store.orgId)}/metadata/types`, { signal }),
  { ttl: 600_000 },
);
// Components load only for the open type, and stay cached per type and org.
const components = useResource<{ components: { fullName: string }[] }>(
  () => (expanded.value ? orgKey(store.orgId, 'metadata', expanded.value) : null),
  (signal) => api(`${orgPath(store.orgId)}/metadata/${expanded.value}`, { signal }),
  { ttl: 300_000 },
);

const typeNames = computed(() => (types.data.value?.types ?? []).map((type) => type.name).sort((a, b) => a.localeCompare(b)));
const shownTypes = computed(() => {
  const matches = fuzzyStrings(typeNames.value, query.value);
  // Keep the open type reachable even when the search no longer matches its name.
  return expanded.value && !matches.includes(expanded.value) ? [expanded.value, ...matches] : matches;
});
const members = computed(() => (components.data.value?.components ?? []).map((component) => component.fullName));
const shownMembers = computed(() => fuzzyStrings(members.value, memberQuery.value));
const selectionMap = computed(() => new Map(store.selections.map((selection) => [selection.type, selection.members])));

const picked = (type: string) => selectionMap.value.get(type) ?? [];
const all = (type: string) => picked(type).includes('*');

function expand(type: string) {
  expanded.value = expanded.value === type ? '' : type;
  memberSearch.value = '';
}

function toggleMember(type: string, member: string) {
  const current = picked(type);
  const next = current.includes(member) ? current.filter((value) => value !== member) : [...current, member];
  const others = store.selections.filter((selection) => selection.type !== type);
  store.selections = next.length ? [...others, { type, members: next }] : others;
}

const remove = (type: string) => (store.selections = store.selections.filter((selection) => selection.type !== type));

function applyPreset(list: string[]) {
  const added = list.filter((type) => !selectionMap.value.has(type)).map((type) => ({ type, members: ['*'] }));
  store.selections = [...store.selections, ...added];
  notify.info('Preset applied', `${list.length} metadata types selected`);
}

async function showPreview() {
  try {
    const response = await api<{ xml: string }>('/manifests/preview', {
      method: 'POST',
      body: JSON.stringify({ selections: store.selections, apiVersion: API_VERSION }),
    });
    preview.value = response.xml;
  } catch (error) {
    notify.error(error);
  }
}
const copyXml = () => void navigator.clipboard.writeText(preview.value);

async function retrieve() {
  if (retrieving.value) return;
  const org = store.orgId;
  const count = store.selectedCount;
  retrieving.value = true;
  try {
    await api('/retrievals', {
      method: 'POST',
      body: JSON.stringify({ org, orgLabel: org, selections: store.selections, apiVersion: API_VERSION }),
    });
    preview.value = '';
    invalidate('jobs:retrievals');
    notify.success('Retrieval started', `${count} components from ${org}`, { label: 'Track it', run: () => void router.push('/history') });
  } catch (error) {
    notify.error(error);
  } finally {
    retrieving.value = false;
  }
}
</script>

<template>
  <div class="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
    <button v-for="preset in PRESETS" :key="preset.label" type="button" class="tile" @click="applyPreset(preset.types)">
      <component :is="preset.icon" :size="18" aria-hidden="true" />
      <span><b>{{ preset.label }}</b><small>{{ preset.types.length }} metadata types</small></span>
    </button>
    <FlowExport />
  </div>

  <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
    <PanelCard title="Metadata types" description="Components load only when you open a type.">
      <template #actions>
        <span class="badge">{{ typeNames.length }} types</span>
        <StaleBar :updated-at="types.updatedAt.value" :refreshing="types.loading.value" @refresh="types.refresh" />
      </template>
      <SearchInput v-model="search" placeholder="Search metadata types…" />
      <LoadingState v-if="types.pending.value" label="Reading metadata from your org…" />
      <EmptyState v-else-if="!shownTypes.length" title="No matching types" text="Try a shorter or different search." />
      <div v-else class="flex max-h-[70vh] flex-col overflow-y-auto">
        <div v-for="type in shownTypes" :key="type" class="shrink-0 border-b border-line">
          <button type="button" class="flex w-full cursor-pointer items-center gap-2 py-2 text-left" :aria-expanded="expanded === type" @click="expand(type)">
            <ChevronRight :size="14" :class="{ 'rotate-90': expanded === type }" aria-hidden="true" />
            <span class="mono flex-1">{{ type }}</span>
            <span v-if="picked(type).length" class="badge badge-accent">{{ all(type) ? 'All' : picked(type).length }}</span>
          </button>
          <div v-if="expanded === type" class="flex flex-col gap-2 pb-3 pl-6">
            <SearchInput v-model="memberSearch" :placeholder="`Search ${type} components by API name…`" />
            <div class="flex items-center justify-between gap-2">
              <Button link class="!p-0" @click="toggleMember(type, '*')">{{ all(type) ? 'Clear type' : 'Select entire type' }}</Button>
              <small class="hint">
                {{ components.pending.value ? 'Loading components…' : `${shownMembers.length}${memberQuery ? ' matching' : ''} of ${members.length} components` }}
              </small>
            </div>
            <LoadingState v-if="components.pending.value" label="Loading components…" />
            <VirtualList v-else :items="shownMembers" :item-height="26" :height="320">
              <template #default="{ item }">
                <label :key="item" class="flex h-[26px] items-center gap-2">
                  <input type="checkbox" :checked="all(type) || picked(type).includes(item)" :disabled="all(type)" @change="toggleMember(type, item)" />
                  <span class="mono truncate">{{ item }}</span>
                </label>
              </template>
              <template #empty><EmptyState title="No components" text="This type has no components in the org." /></template>
            </VirtualList>
          </div>
        </div>
      </div>
    </PanelCard>

    <div class="flex flex-col gap-4">
      <PanelCard title="Selection" description="Ready for a manifest.">
        <template #actions><strong class="text-[length:var(--text-page)]">{{ store.selectedCount }}</strong></template>
        <div v-if="store.selections.length">
          <div v-for="selection in store.selections" :key="selection.type" class="row-item">
            <div class="min-w-0 flex-1">
              <b class="mono block truncate">{{ selection.type }}</b>
              <small class="hint">{{ selection.members.includes('*') ? 'All components' : `${selection.members.length} selected` }}</small>
            </div>
            <Button severity="secondary" text :aria-label="`Remove ${selection.type}`" @click="remove(selection.type)">
              <X :size="16" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <EmptyState v-else :icon="PackageCheck" title="Nothing selected" text="Choose metadata types or individual components." />
        <div class="flex flex-wrap gap-2">
          <Button severity="secondary" label="Preview package.xml" :disabled="!store.selections.length" @click="showPreview" />
          <Button :disabled="!store.selections.length" :loading="retrieving" @click="retrieve">
            <FileArchive :size="16" aria-hidden="true" /> Retrieve metadata
          </Button>
        </div>
      </PanelCard>
      <ManifestTools />
    </div>
  </div>

  <Dialog :visible="!!preview" modal header="package.xml preview" :style="{ width: '46rem' }" :breakpoints="{ '800px': '94vw' }" @update:visible="preview = ''">
    <pre class="code-block">{{ preview }}</pre>
    <template #footer>
      <Button severity="secondary" label="Copy XML" @click="copyXml" />
      <Button :loading="retrieving" @click="retrieve"><FileArchive :size="16" aria-hidden="true" /> Retrieve metadata</Button>
    </template>
  </Dialog>
</template>
