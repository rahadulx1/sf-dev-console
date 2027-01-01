<script setup lang="ts">
import { ArrowLeft, ArrowRight, ChevronRight, GitCompare, PackageCheck, RefreshCw, X } from '@lucide/vue';
import Button from 'primevue/button';
import { computed, ref } from 'vue';
import AppCallout from '@/components/AppCallout.vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import SearchInput from '@/components/SearchInput.vue';
import StaleBar from '@/components/StaleBar.vue';
import VirtualList from '@/components/VirtualList.vue';
import { useDebounced } from '@/composables/useDebounced';
import { orgKey, useResource } from '@/composables/useResource';
import { api, orgPath } from '@/lib/api';
import { fuzzyStrings } from '@/lib/fuzzy';
import type { Selection } from '@/lib/types';

const props = defineProps<{ sourceOrg: string; comparing: boolean }>();
defineEmits<{ back: []; compare: [] }>();
const selections = defineModel<Selection[]>('selections', { required: true });

const expanded = ref('');
const search = ref('');
const memberSearch = ref('');
const query = useDebounced(search);
const memberQuery = useDebounced(memberSearch);

const types = useResource<{ types: { name: string }[] }>(
  () => orgKey(props.sourceOrg, 'metadata-types'),
  (signal) => api(`${orgPath(props.sourceOrg)}/metadata/types`, { signal }),
  { ttl: 600_000 },
);
const components = useResource<{ components: { fullName: string }[] }>(
  () => (expanded.value ? orgKey(props.sourceOrg, 'metadata', expanded.value) : null),
  (signal) => api(`${orgPath(props.sourceOrg)}/metadata/${expanded.value}`, { signal }),
  { ttl: 300_000 },
);

const typeNames = computed(() => (types.data.value?.types ?? []).map((type) => type.name).sort((a, b) => a.localeCompare(b)));
const shownTypes = computed(() => {
  const matches = fuzzyStrings(typeNames.value, query.value);
  return expanded.value && !matches.includes(expanded.value) ? [expanded.value, ...matches] : matches;
});
const members = computed(() => (components.data.value?.components ?? []).map((component) => component.fullName));
const shownMembers = computed(() => fuzzyStrings(members.value, memberQuery.value));

const picked = (type: string) => selections.value.find((selection) => selection.type === type)?.members ?? [];
const selectedCount = computed(() => selections.value.reduce((total, selection) => total + selection.members.length, 0));
const includesCustomFields = computed(() => selections.value.some((selection) => selection.type === 'CustomField'));

function open(type: string) {
  expanded.value = expanded.value === type ? '' : type;
  memberSearch.value = '';
}

function toggleMember(type: string, member: string) {
  const current = picked(type);
  const next = current.includes(member) ? current.filter((value) => value !== member) : [...current, member];
  const others = selections.value.filter((selection) => selection.type !== type);
  selections.value = next.length ? [...others, { type, members: next }] : others;
}

const remove = (type: string) => (selections.value = selections.value.filter((selection) => selection.type !== type));
</script>

<template>
  <AppCallout v-if="includesCustomFields" tone="accent" title="Field-level security will be included">
    Source Profiles and Permission Sets will be retrieved with the selected fields and included in comparison and deployment review.
  </AppCallout>

  <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
    <PanelCard title="Metadata types" :description="`Browsing ${sourceOrg}. Components load only when you open a type.`">
      <template #actions>
        <span class="badge">{{ typeNames.length }} types</span>
        <StaleBar :updated-at="types.updatedAt.value" :refreshing="types.loading.value" @refresh="types.refresh()" />
      </template>

      <template v-if="types.error.value && !types.data.value">
        <AppCallout tone="danger" :title="`Could not load metadata types from ${sourceOrg}`">{{ types.error.value.message }}</AppCallout>
        <div class="flex gap-2">
          <Button severity="secondary" @click="$emit('back')"><ArrowLeft :size="16" aria-hidden="true" /> Choose another org</Button>
          <Button :loading="types.loading.value" :disabled="types.loading.value" @click="types.refresh()">
            <RefreshCw :size="16" aria-hidden="true" /> Retry metadata types
          </Button>
        </div>
      </template>
      <template v-else>
        <SearchInput v-model="search" placeholder="Search metadata types…" />
        <LoadingState v-if="types.pending.value" label="Reading metadata from the source org…" />
        <EmptyState
          v-else-if="!shownTypes.length"
          :title="query ? 'No matching types' : 'No metadata types returned'"
          :text="query ? 'Try a shorter or different search.' : 'Refresh the source org or choose another authorized org.'"
        />
        <div v-else class="max-h-[60vh] overflow-y-auto">
          <div v-for="type in shownTypes" :key="type" class="border-line border-b">
            <button type="button" class="flex w-full cursor-pointer items-center gap-2 py-2 text-left" :aria-expanded="expanded === type" @click="open(type)">
              <ChevronRight :size="14" :class="{ 'rotate-90': expanded === type }" aria-hidden="true" />
              <span class="mono">{{ type }}</span>
              <span v-if="picked(type).length" class="badge badge-accent">{{ picked(type).includes('*') ? 'All' : picked(type).length }}</span>
            </button>
            <div v-if="expanded === type" class="flex flex-col gap-2 pb-3 pl-6">
              <SearchInput v-model="memberSearch" :placeholder="`Search ${type} components by API name…`" />
              <div class="flex flex-wrap items-center justify-between gap-2">
                <button type="button" class="link" @click="toggleMember(type, '*')">{{ picked(type).includes('*') ? 'Clear type' : 'Select entire type' }}</button>
                <small class="hint">
                  {{ components.pending.value ? 'Loading components…' : `${shownMembers.length}${memberQuery ? ' matching' : ''} of ${members.length} components` }}
                </small>
              </div>
              <template v-if="components.error.value && !components.data.value">
                <AppCallout tone="danger" :title="`Could not load ${type} components`">{{ components.error.value.message }}</AppCallout>
                <div><Button severity="secondary" :loading="components.loading.value" @click="components.refresh()">Retry</Button></div>
              </template>
              <LoadingState v-else-if="components.pending.value" label="Loading components…" />
              <VirtualList v-else :items="shownMembers" :item-height="26" :height="280">
                <template #empty><EmptyState title="No components" text="This type has no components in the org." /></template>
                <template #default="{ item }">
                  <label :key="item" class="flex h-[26px] items-center gap-2">
                    <input type="checkbox" :checked="picked(type).includes('*') || picked(type).includes(item)" :disabled="picked(type).includes('*')" @change="toggleMember(type, item)" />
                    <span class="mono truncate">{{ item }}</span>
                  </label>
                </template>
              </VirtualList>
            </div>
          </div>
        </div>
      </template>
    </PanelCard>

    <PanelCard title="Selection" description="Retrieved from the source org for comparison.">
      <template #actions><strong class="text-[length:var(--text-lg)]">{{ selectedCount }}</strong></template>
      <div v-if="selections.length">
        <div v-for="selection in selections" :key="selection.type" class="row-item">
          <div class="min-w-0 flex-1">
            <b class="mono block">{{ selection.type }}</b>
            <small class="hint">{{ selection.members.includes('*') ? 'All components' : `${selection.members.length} selected` }}</small>
          </div>
          <Button severity="secondary" text :aria-label="`Remove ${selection.type}`" @click="remove(selection.type)"><X :size="15" /></Button>
        </div>
      </div>
      <EmptyState v-else :icon="PackageCheck" title="Nothing selected" text="Choose metadata types or individual components to compare." />
      <Button :loading="comparing" :disabled="!selections.length || comparing" @click="$emit('compare')">
        <GitCompare :size="16" aria-hidden="true" /> Compare with target <ArrowRight :size="16" aria-hidden="true" />
      </Button>
      <Button severity="secondary" @click="$emit('back')"><ArrowLeft :size="16" aria-hidden="true" /> Back to orgs</Button>
    </PanelCard>
  </div>
</template>
