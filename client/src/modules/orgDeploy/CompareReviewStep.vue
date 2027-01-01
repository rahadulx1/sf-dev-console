<script setup lang="ts">
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Download, Info, ShieldAlert, TriangleAlert, X } from '@lucide/vue';
import Button from 'primevue/button';
import { computed, reactive, ref } from 'vue';
import AppCallout from '@/components/AppCallout.vue';
import EmptyState from '@/components/EmptyState.vue';
import SearchInput from '@/components/SearchInput.vue';
import type { CompareResult, ComparisonRow, ComparisonStatus } from '@/lib/types';
import DiffPanel from './DiffPanel.vue';
import { STATUS_BADGE, STATUS_LABEL } from './status';

const props = defineProps<{ compare: CompareResult }>();
defineEmits<{ back: []; next: [] }>();
const selected = defineModel<Set<string>>('selected', { required: true });
const destructive = defineModel<Set<string>>('destructive', { required: true });

const FILTERS: [ComparisonStatus | 'all', string][] = [
  ['all', 'All items'],
  ['new', 'New'],
  ['changed', 'Changed'],
  ['missing-source', 'Target only'],
  ['identical', 'No difference'],
];

const query = ref('');
const status = ref<ComparisonStatus | 'all'>('all');
const activeType = ref('all');
const activeKey = ref(props.compare.rows[0]?.key ?? '');
const openTypes = reactive(new Set<string>());
const trayOpen = ref(false);

const counts = computed(() => {
  const result: Record<string, number> = { all: props.compare.rows.length, new: 0, changed: 0, identical: 0, 'missing-source': 0, unknown: 0 };
  for (const row of props.compare.rows) result[row.status]++;
  return result;
});
const types = computed(() => {
  const grouped = new Map<string, ComparisonRow[]>();
  for (const row of props.compare.rows) grouped.set(row.type, [...(grouped.get(row.type) ?? []), row]);
  return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b));
});
const visible = computed(() => {
  const needle = query.value.trim().toLowerCase();
  return props.compare.rows.filter(
    (row) =>
      (status.value === 'all' || row.status === status.value) &&
      (activeType.value === 'all' || row.type === activeType.value) &&
      (!needle || row.fullName.toLowerCase().includes(needle) || row.type.toLowerCase().includes(needle)),
  );
});
const activeRow = computed(() => props.compare.rows.find((row) => row.key === activeKey.value));
const position = computed(() => Math.max(0, visible.value.findIndex((row) => row.key === activeKey.value) + 1));
const isChecked = (key: string) => selected.value.has(key) || destructive.value.has(key);
const checkedRows = computed(() => props.compare.rows.filter((row) => isChecked(row.key)));
const checkedCount = computed(() => selected.value.size + destructive.value.size);
const selectable = computed(() => visible.value.filter((row) => row.status !== 'missing-source'));
const allVisibleSelected = computed(() => selectable.value.length > 0 && selectable.value.every((row) => selected.value.has(row.key)));
const confirmedMissing = computed(() => props.compare.dependencies.filter((dependency) => dependency.confidence === 'confirmed-missing'));
const potential = computed(() => props.compare.dependencies.filter((dependency) => dependency.confidence === 'potential'));

// Target-only components are deletions, kept apart so that "select visible" can never queue one.
function toggle(row: ComparisonRow) {
  const model = row.status === 'missing-source' ? destructive : selected;
  const next = new Set(model.value);
  if (!next.delete(row.key)) next.add(row.key);
  model.value = next;
}

function selectVisible(on: boolean) {
  const next = new Set(selected.value);
  for (const row of selectable.value) on ? next.add(row.key) : next.delete(row.key);
  selected.value = next;
}

function toggleType(type: string) {
  if (!openTypes.delete(type)) openTypes.add(type);
}

function move(direction: -1 | 1) {
  const rows = visible.value;
  if (!rows.length) return;
  const current = rows.findIndex((row) => row.key === activeKey.value);
  activeKey.value = rows[current < 0 ? 0 : (current + direction + rows.length) % rows.length].key;
}

function exportResults() {
  const quote = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const csv = [
    ['Name', 'Metadata type', 'Difference type', 'Selected'].map(quote).join(','),
    ...visible.value.map((row) => [row.fullName, row.type, STATUS_LABEL[row.status], isChecked(row.key) ? 'Yes' : 'No'].map(quote).join(',')),
  ].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `comparison-${props.compare.sourceOrg}-to-${props.compare.targetOrg}.csv`.replaceAll(/[^A-Za-z0-9_.-]/g, '_');
  link.click();
  URL.revokeObjectURL(url);
}
</script>

<template>
  <AppCallout v-if="!compare.targetAvailable" tone="danger" :icon="TriangleAlert" title="Could not read metadata from the target org">
    {{ compare.targetError || 'The target retrieval failed.' }} Results are marked unknown until the target can be read.
  </AppCallout>
  <AppCallout v-if="confirmedMissing.length" tone="danger" :icon="ShieldAlert" :title="`${confirmedMissing.length} possible missing dependencies`">
    References found in the selected metadata could not be found in this selection or the target org. Verify them before deployment.
  </AppCallout>
  <AppCallout v-else-if="potential.length" tone="accent" :icon="Info" :title="`${potential.length} references could not be verified`">
    These references are informational because the target metadata list was unavailable.
  </AppCallout>
  <AppCallout v-if="compare.includedFieldLevelSecurity" tone="accent" :icon="ShieldAlert" title="Field-level security included from the source org">
    Profile and Permission Set differences shown below are scoped to the Custom Fields in this comparison. Keep the required security components selected to deploy their FLS.
  </AppCallout>
  <AppCallout v-if="counts['missing-source']" tone="danger" :icon="TriangleAlert" title="Target-only metadata is never deleted automatically">
    Select a target-only row explicitly to add it to destructiveChangesPost.xml. Unselected target-only components are ignored.
  </AppCallout>

  <div class="card">
    <div class="card-head">
      <span><span class="hint">Source</span> <b>{{ compare.sourceOrg }}</b> → <span class="hint">Target</span> <b>{{ compare.targetOrg }}</b></span>
      <SearchInput v-model="query" placeholder="Filter metadata…" />
    </div>
    <div class="card-body flex flex-col gap-3">
      <div class="flex flex-wrap gap-2">
        <Button v-for="[value, label] in FILTERS" :key="value" severity="secondary" :text="status !== value" :aria-pressed="status === value" @click="status = value">
          {{ label }} <span class="badge">{{ counts[value] }}</span>
        </Button>
      </div>

      <div class="grid items-start gap-3 lg:grid-cols-[240px_minmax(0,1fr)]">
        <aside class="max-h-[60vh] overflow-y-auto text-[0.8125rem]" aria-label="Compared types">
          <button type="button" class="type-filter" :class="{ 'is-active': activeType === 'all' }" @click="activeType = 'all'">
            <span>All metadata</span><b>{{ compare.rows.length }}</b>
          </button>
          <template v-for="[type, rows] in types" :key="type">
            <div class="flex items-center">
              <button type="button" class="cursor-pointer p-1" :aria-label="`${openTypes.has(type) ? 'Hide' : 'Show'} ${type} components`" @click="toggleType(type)">
                <ChevronRight :size="13" :class="{ 'rotate-90': openTypes.has(type) }" />
              </button>
              <button type="button" class="type-filter" :class="{ 'is-active': activeType === type }" @click="activeType = type">
                <span>{{ type }}</span><b>{{ rows.length }}</b>
              </button>
            </div>
            <template v-if="openTypes.has(type)">
              <button v-for="row in rows" :key="row.key" type="button" class="type-filter pl-7" @click="(activeType = type), (activeKey = row.key)">
                <span class="truncate">{{ row.fullName }}</span><small class="hint">{{ STATUS_LABEL[row.status] }}</small>
              </button>
            </template>
          </template>
        </aside>

        <div class="flex min-w-0 flex-col gap-2">
          <div class="flex flex-wrap items-center gap-3">
            <label class="flex items-center gap-2">
              <input type="checkbox" :checked="allVisibleSelected" @change="selectVisible(($event.target as HTMLInputElement).checked)" />
              {{ checkedCount }} selected
            </label>
            <button type="button" class="link" @click="selectVisible(true)">Select visible</button>
            <button type="button" class="link" @click="selectVisible(false)">Clear visible</button>
            <button type="button" class="link flex items-center gap-1" @click="exportResults"><Download :size="14" aria-hidden="true" /> Export results</button>
            <span class="hint ml-auto">{{ visible.length }} items</span>
          </div>

          <div class="table-scroll !max-h-[40vh]">
            <table class="plain-table data-grid">
              <thead>
                <tr><th><span class="sr-only">Selected</span></th><th>Name</th><th>Metadata type</th><th>Difference type</th></tr>
              </thead>
              <tbody>
                <tr v-for="row in visible" :key="row.key" class="cursor-pointer" :class="{ 'is-selected': activeKey === row.key }" @click="activeKey = row.key">
                  <td @click.stop>
                    <input
                      type="checkbox"
                      :checked="isChecked(row.key)"
                      :aria-label="row.status === 'missing-source' ? `Delete ${row.fullName} from target` : `Select ${row.fullName}`"
                      @change="toggle(row)"
                    />
                  </td>
                  <td><button type="button" class="cursor-pointer" @click="activeKey = row.key">{{ row.fullName }}</button></td>
                  <td>{{ row.type }}</td>
                  <td><span class="badge" :class="STATUS_BADGE[row.status]">{{ STATUS_LABEL[row.status] }}</span></td>
                </tr>
              </tbody>
            </table>
            <EmptyState v-if="!visible.length" title="No matching metadata" text="Try another type, status, or search term." />
          </div>
        </div>
      </div>
    </div>
  </div>

  <DiffPanel :compare="compare" :row="activeRow" :position="position" :total="visible.length" @move="move" />

  <div class="flex flex-wrap items-center justify-between gap-2">
    <Button severity="secondary" @click="$emit('back')"><ArrowLeft :size="16" aria-hidden="true" /> Back to metadata</Button>
    <button type="button" class="link flex items-center gap-1" :aria-expanded="trayOpen" @click="trayOpen = !trayOpen">
      {{ checkedCount }} component{{ checkedCount === 1 ? '' : 's' }} selected <ChevronDown :size="14" :class="{ 'rotate-180': trayOpen }" />
    </button>
    <Button :disabled="!checkedCount" @click="$emit('next')">Deployment settings <ArrowRight :size="16" aria-hidden="true" /></Button>
  </div>

  <section v-if="trayOpen" class="card">
    <div class="card-head"><b>Selected items</b><span class="badge">{{ checkedRows.length }}</span></div>
    <div class="card-body max-h-64 overflow-y-auto">
      <div v-for="row in checkedRows" :key="row.key" class="row-item">
        <button type="button" class="min-w-0 flex-1 cursor-pointer text-left" @click="activeKey = row.key">
          <b class="block truncate">{{ row.fullName }}</b><small class="hint">{{ row.type }}</small>
        </button>
        <span class="badge" :class="STATUS_BADGE[row.status]">{{ STATUS_LABEL[row.status] }}</span>
        <Button severity="secondary" text :aria-label="`Remove ${row.fullName} from the selection`" @click="toggle(row)"><X :size="15" /></Button>
      </div>
    </div>
  </section>
</template>
