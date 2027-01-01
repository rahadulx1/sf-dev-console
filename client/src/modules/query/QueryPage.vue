<script setup lang="ts">
import { Check, Copy, Database, Download, Play, Trash2 } from '@lucide/vue';
import Button from 'primevue/button';
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';
import AppPagination from '@/components/AppPagination.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import { useHotkey } from '@/composables/useHotkey';
import { useNotify } from '@/composables/useNotify';
import { orgKey, useResource } from '@/composables/useResource';
import { useStored } from '@/composables/useStored';
import { api, errorMessage, orgPath } from '@/lib/api';
import { cellValue, downloadCsv, toTsv } from '@/lib/format';
import { fuzzyScore } from '@/lib/fuzzy';
import type { SalesforceField } from '@/lib/types';
import { useOrgStore } from '@/stores/org';

const DEFAULT_QUERY = 'SELECT Id, Name\nFROM Account\nORDER BY CreatedDate DESC\nLIMIT 100';
const MAX_SUGGESTIONS = 10;
const EDITOR_MAX_HEIGHT = 320;
/**
 * Salesforce's default query API page size. Not configurable by this app, so the "batch"
 * count shown after a query completes is a deterministic estimate, not a live measurement —
 * the CLI runs the whole query as one blocking call and reports no incremental progress.
 */
const QUERY_BATCH_SIZE = 2000;

const store = useOrgStore();
const notify = useNotify();
const editor = ref<HTMLTextAreaElement>();
const editorWrap = ref<HTMLDivElement>();

const soql = useStored('sf-soql-draft', DEFAULT_QUERY);
const tooling = ref(false);
const result = shallowRef<any>();
const running = ref(false);
const deleting = ref(false);
const busy = computed(() => running.value || deleting.value);
const elapsedMs = ref(0);
const durationMs = ref<number | null>(null);
const page = ref(1);
const size = ref(50);
const selected = ref<string[]>([]);
const suggestions = ref<string[]>([]);
const active = ref(0);
const cursor = ref(0);
const confirming = ref(false);

function clearResult() {
  result.value = undefined;
  selected.value = [];
  suggestions.value = [];
  confirming.value = false;
}
// Rows belong to the org and API they came from.
watch([() => store.orgId, tooling], clearResult);

const objectName = computed(() => soql.value.match(/\bFROM\s+([A-Za-z][A-Za-z0-9_]*)/i)?.[1] || '');

const objects = useResource<{ objects: string[] }>(
  () => orgKey(store.orgId, 'objects', tooling.value ? 'tooling' : 'all'),
  (signal) => api(`${orgPath(store.orgId)}/objects?category=all&tooling=${tooling.value}`, { signal }),
  { ttl: 600_000 },
);
const describe = useResource<{ describe: { fields?: SalesforceField[] } }>(
  () => (objectName.value ? orgKey(store.orgId, 'describe', objectName.value, tooling.value) : null),
  (signal) => api(`${orgPath(store.orgId)}/objects/${objectName.value}?tooling=${tooling.value}`, { signal }),
  { ttl: 600_000 },
);
const objectNames = computed(() => (Array.isArray(objects.data.value?.objects) ? objects.data.value!.objects : []));
const fields = computed(() => describe.data.value?.describe?.fields ?? []);
const fieldTypes = computed(() => new Map(fields.value.map((field) => [field.name, field.type])));

// Grows the editor to fit the query (up to a cap, then it scrolls).
function fit() {
  const element = editor.value;
  if (!element) return;
  element.style.height = 'auto';
  element.style.height = `${Math.min(element.scrollHeight + 2, EDITOR_MAX_HEIGHT)}px`;
}
watch(soql, () => nextTick(fit));

// A click anywhere outside the editor (or its suggestion dropdown) dismisses suggestions.
function dismiss(event: MouseEvent) {
  if (!editorWrap.value?.contains(event.target as Node)) suggestions.value = [];
}
onMounted(() => {
  fit();
  document.addEventListener('mousedown', dismiss);
});
onUnmounted(() => document.removeEventListener('mousedown', dismiss));

function updateSuggestions(position: number) {
  cursor.value = position;
  const before = soql.value.slice(0, position);
  const fromMatch = before.match(/\bFROM\s+([A-Za-z0-9_]*)$/i);
  const token = before.match(/[A-Za-z0-9_]*$/)?.[0] || '';
  if (!fromMatch && !objectName.value) return void (suggestions.value = []);
  const source = fromMatch ? objectNames.value : fields.value.map((field) => field.name);
  const needle = fromMatch ? fromMatch[1] : token;
  suggestions.value = source
    .map((name) => ({ name, score: fuzzyScore(name, needle) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, MAX_SUGGESTIONS)
    .map((entry) => entry.name);
  active.value = 0;
}

function onInput(event: Event) {
  const element = event.target as HTMLTextAreaElement;
  soql.value = element.value;
  updateSuggestions(element.selectionStart);
}

function moveCaret(position: number) {
  void nextTick(() => {
    editor.value?.focus();
    editor.value?.setSelectionRange(position, position);
  });
}

function choose(name: string) {
  const before = soql.value.slice(0, cursor.value);
  const after = soql.value.slice(cursor.value);
  const start = before.search(/[A-Za-z0-9_]*$/);
  soql.value = before.slice(0, start) + name + after;
  suggestions.value = [];
  moveCaret(start + name.length);
}

function onKeyDown(event: KeyboardEvent) {
  const position = (event.target as HTMLTextAreaElement).selectionStart;
  // Ctrl/Cmd+Enter is handled by the window shortcut.
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) return;
  // Tab straight after SELECT expands every field on the FROM object.
  if (event.key === 'Tab' && /^\s*SELECT\s*$/i.test(soql.value.slice(0, position)) && fields.value.length) {
    event.preventDefault();
    const names = fields.value.map((field) => field.name).join(', ');
    soql.value = soql.value.slice(0, position) + ' ' + names + soql.value.slice(position);
    suggestions.value = [];
    moveCaret(position + names.length + 1);
    return;
  }
  const count = suggestions.value.length;
  if (!count || !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) return;
  event.preventDefault();
  if (event.key === 'ArrowDown') active.value = (active.value + 1) % count;
  if (event.key === 'ArrowUp') active.value = (active.value - 1 + count) % count;
  if (event.key === 'Enter') choose(suggestions.value[active.value]);
  if (event.key === 'Escape') suggestions.value = [];
}

async function run() {
  if (busy.value || !soql.value.trim()) return;
  const org = store.orgId;
  running.value = true;
  selected.value = [];
  page.value = 1;
  durationMs.value = null;
  elapsedMs.value = 0;
  const startedAt = Date.now();
  // One blocking CLI call, so an elapsed timer is the only progress there is to show.
  const timer = window.setInterval(() => (elapsedMs.value = Date.now() - startedAt), 100);
  try {
    const response = await api('/query', { method: 'POST', body: JSON.stringify({ org, query: soql.value, tooling: tooling.value }) });
    if (org !== store.orgId) return;
    result.value = response;
    durationMs.value = Date.now() - startedAt;
  } catch (error) {
    notify.error(error);
  } finally {
    window.clearInterval(timer);
    running.value = false;
  }
}
useHotkey('Enter', () => void run());

const records = computed<any[]>(() => result.value?.records ?? []);
const columns = computed(() => (records.value[0] ? Object.keys(records.value[0]).filter((key) => key !== 'attributes') : []));
const visible = computed(() => records.value.slice((page.value - 1) * size.value, page.value * size.value));
const pageIds = computed(() => visible.value.map((record) => record.Id).filter(Boolean) as string[]);
const pageSelected = computed(() => visible.value.length > 0 && visible.value.every((record) => selected.value.includes(record.Id)));
const deletePhrase = computed(() => `DELETE ${selected.value.length} RECORDS FROM ${objectName.value}`);

const summary = computed(() => {
  if (!result.value) return '';
  const total = result.value.totalSize ?? records.value.length;
  const batches = Math.max(1, Math.ceil(total / QUERY_BATCH_SIZE));
  const parts = [
    `${total.toLocaleString()} record${total === 1 ? '' : 's'}`,
    `~${batches} batch${batches === 1 ? '' : 'es'} (up to ${QUERY_BATCH_SIZE.toLocaleString()} each)`,
    `${selected.value.length} selected`,
  ];
  if (durationMs.value != null) parts.push(`fetched in ${(durationMs.value / 1000).toFixed(2)}s`);
  return parts.join(' · ');
});

function togglePage() {
  const ids = pageIds.value;
  selected.value = ids.every((id) => selected.value.includes(id))
    ? selected.value.filter((id) => !ids.includes(id))
    : [...new Set([...selected.value, ...ids])];
}
function toggleRow(id: string) {
  selected.value = selected.value.includes(id) ? selected.value.filter((value) => value !== id) : [...selected.value, id];
}

async function copyRows() {
  const rows = selected.value.length ? records.value.filter((record) => selected.value.includes(record.Id)) : records.value;
  try {
    await navigator.clipboard.writeText(toTsv(rows, columns.value));
  } catch (error) {
    return void notify.error('Could not copy to the clipboard', errorMessage(error));
  }
  notify.success('Copied for Excel', `${rows.length} rows as tab-separated values`);
}

async function deleteRecords(confirmation: string) {
  if (deleting.value) return;
  const org = store.orgId;
  const sobject = objectName.value;
  deleting.value = true;
  try {
    const response = await api<{ deleted: string[]; failed: { id: string; error: string }[] }>('/data/records/delete', {
      method: 'POST',
      body: JSON.stringify({ org, sobject, recordIds: selected.value, confirmation, tooling: tooling.value }),
    });
    if (org === store.orgId && result.value) {
      const gone = new Set(response.deleted);
      result.value = {
        ...result.value,
        records: records.value.filter((record) => !gone.has(record.Id)),
        totalSize: (result.value.totalSize || records.value.length) - gone.size,
      };
      selected.value = [];
      confirming.value = false;
    }
    if (response.failed.length) notify.error(`${response.failed.length} record(s) could not be deleted`, response.failed[0]?.error);
    else notify.success(`${response.deleted.length} record(s) deleted`, sobject);
  } catch (error) {
    notify.error(error);
  } finally {
    deleting.value = false;
  }
}
</script>

<template>
  <PanelCard title="SOQL editor" description="Schema-aware completion. Press Tab straight after SELECT to expand every field on the FROM object.">
    <template #actions>
      <label class="flex items-center gap-2" title="Run this query through the Salesforce Tooling API">
        <input v-model="tooling" type="checkbox" :disabled="busy" /> Tooling API
      </label>
      <span class="hint"><kbd>⌘↵</kbd> run</span>
      <Button :loading="running" :disabled="busy || !soql.trim()" @click="run"><Play :size="16" aria-hidden="true" /> Run query</Button>
    </template>

    <div ref="editorWrap" class="relative">
      <textarea
        ref="editor"
        class="code-input"
        :value="soql"
        rows="1"
        spellcheck="false"
        aria-label="SOQL query"
        @input="onInput"
        @click="updateSuggestions(($event.target as HTMLTextAreaElement).selectionStart)"
        @keydown="onKeyDown"
      />
      <div v-if="suggestions.length" class="suggestions">
        <button
          v-for="(suggestion, index) in suggestions"
          :key="suggestion"
          type="button"
          :class="{ 'is-active': index === active }"
          @mousedown.prevent="choose(suggestion)"
        >
          <span>{{ suggestion }}</span>
          <small class="hint">{{ fieldTypes.get(suggestion) ?? 'SObject' }}</small>
        </button>
      </div>
    </div>
    <div class="hint flex flex-wrap justify-between gap-2 text-[0.8125rem]">
      <span v-if="objectName" class="flex items-center gap-1">
        <Check :size="13" aria-hidden="true" /> Schema loaded: <b class="mono">{{ objectName }}</b> · {{ fields.length }} fields{{ describe.loading.value ? ' · refreshing' : '' }}
      </span>
      <span v-else>Type FROM to browse Salesforce objects</span>
      <span>{{ tooling ? 'Tooling API' : 'Standard API' }}</span>
    </div>
    <LoadingState v-if="running" :label="`Fetching records from Salesforce… ${(elapsedMs / 1000).toFixed(1)}s elapsed`" />
  </PanelCard>

  <PanelCard v-if="result" title="Query results" :description="summary">
    <template #actions>
      <Button severity="secondary" :disabled="!records.length" @click="copyRows">
        <Copy :size="16" aria-hidden="true" /> Copy {{ selected.length ? 'selected' : 'all' }}
      </Button>
      <Button severity="secondary" :disabled="!records.length" @click="downloadCsv(records, 'salesforce-query.csv')">
        <Download :size="16" aria-hidden="true" /> CSV
      </Button>
      <Button severity="danger" outlined :disabled="!selected.length || !objectName" @click="confirming = true">
        <Trash2 :size="16" aria-hidden="true" /> Delete selected
      </Button>
    </template>
    <template v-if="records.length">
      <div class="table-scroll">
        <table class="plain-table data-grid">
          <thead>
            <tr>
              <th class="w-10"><input type="checkbox" aria-label="Select all rows on this page" :checked="pageSelected" @change="togglePage" /></th>
              <th v-for="column in columns" :key="column">{{ column }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(record, index) in visible" :key="record.Id || index" :class="{ 'is-selected': record.Id && selected.includes(record.Id) }">
              <td>
                <input
                  type="checkbox"
                  aria-label="Select row"
                  :disabled="!record.Id"
                  :checked="!!record.Id && selected.includes(record.Id)"
                  @change="record.Id && toggleRow(record.Id)"
                />
              </td>
              <td v-for="column in columns" :key="column" :title="cellValue(record[column])" :class="{ mono: column === 'Id' }">
                {{ cellValue(record[column]) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <AppPagination v-model:page="page" v-model:size="size" :total="records.length" />
    </template>
    <EmptyState v-else :icon="Database" title="No records" text="The query completed without returning records." />
  </PanelCard>
  <p v-else class="hint flex items-center gap-1">
    <Database :size="12" aria-hidden="true" /> Results appear here. Queries are read-only; deleting rows requires a typed confirmation.
  </p>

  <ConfirmDialog
    v-if="confirming"
    :title="`Delete ${selected.length} ${objectName} record(s)`"
    :phrase="deletePhrase"
    description="This changes the Salesforce org and may trigger automation. Type the confirmation exactly:"
    confirm-label="Delete records"
    :busy="deleting"
    @confirm="deleteRecords"
    @close="confirming = false"
  />
</template>
