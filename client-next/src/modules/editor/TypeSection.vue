<script setup lang="ts">
import { Archive, ChevronRight, Folder, FolderOpen, FolderPlus, LoaderCircle, Pencil, RefreshCw, Trash2 } from '@lucide/vue';
import { computed } from 'vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import VirtualList from '@/components/VirtualList.vue';
import { orgKey, useResource } from '@/composables/useResource';
import { api, orgPath } from '@/lib/api';
import { fuzzyStrings } from '@/lib/fuzzy';
import FileChip from './FileChip.vue';
import { componentKey, fileLabel, tabKey, type ComponentFiles, type EditorTypeDef } from './types';

const props = defineProps<{
  def: EditorTypeDef;
  orgId: string;
  query: string;
  open: boolean;
  expanded: Set<string>;
  componentFiles: Record<string, ComponentFiles>;
  busyComponent: string | null;
  activeTabKey: string | null;
}>();
const emit = defineEmits<{
  toggle: [];
  component: [fullName: string];
  file: [fullName: string, file: string];
  refresh: [fullName: string];
  backup: [fullName: string];
  rename: [fullName: string];
  remove: [fullName: string];
  add: [fullName: string, kind: string];
}>();

const ROW_HEIGHT = 22;
const BUNDLE_FILE_KINDS: Record<string, string[]> = {
  LightningComponentBundle: ['STYLE'],
  AuraDefinitionBundle: ['CONTROLLER', 'HELPER', 'RENDERER', 'STYLE', 'DESIGN', 'DOCUMENTATION', 'SVG'],
};

type Row = { kind: 'component' | 'file' | 'add'; fullName: string; value: string };

const components = useResource<{ components: { fullName: string; manageableState?: string }[] }>(
  () => (props.open ? orgKey(props.orgId, 'metadata', props.def.type) : null),
  (signal) => api(`${orgPath(props.orgId)}/metadata/${props.def.type}`, { signal }),
  { ttl: 300_000 },
);
const names = computed(() =>
  (components.data.value?.components ?? [])
    .filter((component) => component.manageableState !== 'installed')
    .map((component) => component.fullName)
    .sort((left, right) => left.localeCompare(right)),
);
const shown = computed(() => (props.query ? fuzzyStrings(names.value, props.query) : names.value));

function rank(file: string) {
  const name = file.toLowerCase();
  if (name.endsWith('.html') || name.endsWith('.cmp')) return 0;
  if (name.endsWith('.js')) return 1;
  if (name.endsWith('.css')) return 2;
  if (name.endsWith('-meta.xml')) return 4;
  return 3;
}

const rows = computed(() => {
  const next: Row[] = [];
  const apex = props.def.type === 'ApexClass' || props.def.type === 'ApexTrigger';
  for (const fullName of shown.value) {
    next.push({ kind: 'component', fullName, value: '' });
    const key = componentKey(props.orgId, props.def.type, fullName);
    const entry = props.componentFiles[key];
    if (!props.expanded.has(key) || !entry) continue;

    const files = apex ? entry.files.filter((file) => !file.toLowerCase().endsWith('-meta.xml')) : entry.files;
    for (const file of [...files].sort((a, b) => rank(a) - rank(b) || fileLabel(a).localeCompare(fileLabel(b)))) {
      next.push({ kind: 'file', fullName, value: file });
    }
    if (props.def.bundle) {
      for (const kind of BUNDLE_FILE_KINDS[props.def.type] ?? []) {
        if (kind !== 'STYLE' || !entry.files.some((file) => file.endsWith('.css'))) next.push({ kind: 'add', fullName, value: kind });
      }
    }
  }
  return next;
});

const key = (fullName: string) => componentKey(props.orgId, props.def.type, fullName);
const isActive = (row: Row) => props.activeTabKey === tabKey(props.orgId, props.def.type, row.fullName, row.value);
</script>

<template>
  <div>
    <button type="button" class="editor-section-head" :aria-expanded="open" @click="emit('toggle')">
      <ChevronRight :size="14" :class="{ 'rotate-90': open }" aria-hidden="true" />
      <component :is="open ? FolderOpen : Folder" :size="14" aria-hidden="true" />
      <span>{{ def.label }}</span>
      <span v-if="open && !components.pending.value" class="hint ml-auto">({{ shown.length }}/{{ names.length }})</span>
    </button>
    <template v-if="open">
      <LoadingState v-if="components.pending.value" />
      <EmptyState v-else-if="!shown.length" title="No components" text="Nothing matches, or this org has none of this type." />
      <VirtualList v-else :items="rows" :item-height="ROW_HEIGHT" :height="360" :reset-key="`${def.type}:${query}`" class="ml-2.5">
        <template #default="{ item: row }">
          <div v-if="row.kind === 'component'" :key="`c:${row.fullName}`" class="explorer-row explorer-component" :class="{ 'is-open': expanded.has(key(row.fullName)) }">
            <button
              type="button"
              class="explorer-component-main"
              :aria-expanded="expanded.has(key(row.fullName))"
              :title="row.fullName"
              @click="emit('component', row.fullName)"
            >
              <ChevronRight :size="12" :class="{ 'rotate-90': expanded.has(key(row.fullName)) }" aria-hidden="true" />
              <component :is="expanded.has(key(row.fullName)) ? FolderOpen : Folder" :size="14" aria-hidden="true" />
              <span>{{ row.fullName }}</span>
            </button>
            <LoaderCircle v-if="busyComponent === key(row.fullName)" :size="12" class="mr-1 animate-spin" aria-hidden="true" />
            <span class="explorer-actions">
              <button type="button" title="Refresh from org" :aria-label="`Refresh ${row.fullName} from org`" @click="emit('refresh', row.fullName)"><RefreshCw :size="12" /></button>
              <button type="button" title="Backup as ZIP" :aria-label="`Back up ${row.fullName} as ZIP`" @click="emit('backup', row.fullName)"><Archive :size="12" /></button>
              <button type="button" title="Rename" :aria-label="`Rename ${row.fullName}`" @click="emit('rename', row.fullName)"><Pencil :size="12" /></button>
              <button type="button" title="Delete" :aria-label="`Delete ${row.fullName}`" @click="emit('remove', row.fullName)"><Trash2 :size="12" /></button>
            </span>
          </div>
          <button
            v-else-if="row.kind === 'file'"
            :key="`f:${row.fullName}:${row.value}`"
            type="button"
            class="explorer-row explorer-file"
            :class="{ 'is-active': isActive(row) }"
            :aria-current="isActive(row) ? 'page' : undefined"
            :title="fileLabel(row.value)"
            @click="emit('file', row.fullName, row.value)"
          >
            <FileChip :file="row.value" />
            <span class="truncate">{{ fileLabel(row.value) }}</span>
          </button>
          <button v-else :key="`a:${row.fullName}:${row.value}`" type="button" class="explorer-row explorer-file" @click="emit('add', row.fullName, row.value)">
            <FolderPlus :size="13" aria-hidden="true" />
            <span>Add {{ row.value.toLowerCase() }}</span>
          </button>
        </template>
      </VirtualList>
    </template>
  </div>
</template>
