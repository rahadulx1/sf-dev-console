<script setup lang="ts">
import { Pencil, Save, SearchCode } from '@lucide/vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import { computed, ref, shallowRef, watch } from 'vue';
import EmptyState from '@/components/EmptyState.vue';
import PanelCard from '@/components/PanelCard.vue';
import SearchInput from '@/components/SearchInput.vue';
import { useDebounced } from '@/composables/useDebounced';
import { useNotify } from '@/composables/useNotify';
import { orgKey, useResource } from '@/composables/useResource';
import { api, orgPath } from '@/lib/api';
import { cellValue } from '@/lib/format';
import { fuzzySearch } from '@/lib/fuzzy';
import type { SalesforceField } from '@/lib/types';
import { useOrgStore } from '@/stores/org';
import FieldInput from './FieldInput.vue';

const store = useOrgStore();
const notify = useNotify();
const sobject = ref('Account');
const recordId = ref('');
const record = shallowRef<Record<string, unknown>>();
const loadedFor = shallowRef<{ sobject: string; id: string }>();
const draft = ref<Record<string, unknown>>({});
const editing = ref(false);
const busy = ref(false);
const search = ref('');
const query = useDebounced(search);

// A loaded record belongs to one org; saving it into another would be wrong.
watch(
  () => store.orgId,
  () => {
    record.value = undefined;
    loadedFor.value = undefined;
    editing.value = false;
  },
);

// The describe is cached and shared with the query page, so re-inspecting is one call.
const describe = useResource<{ describe: { fields?: SalesforceField[] } }>(
  () => (loadedFor.value ? orgKey(store.orgId, 'describe', loadedFor.value.sobject) : null),
  (signal) => api(`${orgPath(store.orgId)}/objects/${loadedFor.value!.sobject}`, { signal }),
  { ttl: 600_000 },
);
const fields = computed(() => describe.data.value?.describe?.fields ?? []);
const fieldMap = computed(() => new Map(fields.value.map((field) => [field.name, field])));
const entries = computed(() => Object.entries(record.value ?? {}).filter(([key]) => key !== 'attributes'));
const visible = computed(() =>
  fuzzySearch(entries.value, query.value, ([key, value]) => [
    fieldMap.value.get(key)?.label || '',
    key,
    fieldMap.value.get(key)?.type || '',
    cellValue(value),
  ]),
);
const editableCount = computed(() => fields.value.filter((field) => field.updateable).length);

// What to load is fixed when asked: the inputs stay editable while the answer is on its way.
const asked = () => ({ org: store.orgId, sobject: sobject.value, id: recordId.value });

async function load({ org, sobject, id }: ReturnType<typeof asked>) {
  const data = await api<Record<string, unknown>>('/data/record', {
    method: 'POST',
    body: JSON.stringify({ org, sobject, recordId: id }),
  });
  if (org !== store.orgId) return;
  record.value = data;
  draft.value = Object.fromEntries(Object.entries(data).filter(([key]) => key !== 'attributes'));
  loadedFor.value = { sobject, id };
  editing.value = false;
}

async function withBusy(work: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  try {
    await work();
  } catch (error) {
    notify.error(error);
  } finally {
    busy.value = false;
  }
}

function inspect() {
  if (!recordId.value.trim() || !sobject.value.trim()) return;
  const wanted = asked();
  void withBusy(() => load(wanted));
}

function save() {
  const current = record.value;
  const target = loadedFor.value;
  if (!current || !target) return;
  const org = store.orgId;
  const changes = Object.fromEntries(
    Object.entries(draft.value).filter(([key, value]) => value !== current[key] && fieldMap.value.get(key)?.updateable),
  );
  const count = Object.keys(changes).length;
  if (!count) return void notify.error('No field values have changed.');
  void withBusy(async () => {
    await api('/data/record/update', {
      method: 'POST',
      body: JSON.stringify({ org, sobject: target.sobject, recordId: target.id, changes }),
    });
    notify.success(`${count} field${count === 1 ? '' : 's'} updated`, `${target.sobject} ${target.id}`);
    await load({ org, ...target });
  });
}

function cancel() {
  editing.value = false;
  draft.value = Object.fromEntries(entries.value);
}
</script>

<template>
  <PanelCard title="Record inspector" description="Retrieve, review, and update fields permitted by Salesforce field-level security.">
    <template #actions>
      <Button v-if="record && !editing" severity="secondary" :disabled="!fields.length" @click="editing = true">
        <Pencil :size="16" aria-hidden="true" /> Edit record
      </Button>
      <template v-if="editing">
        <Button severity="secondary" label="Cancel" @click="cancel" />
        <Button :loading="busy" @click="save"><Save :size="16" aria-hidden="true" /> Save changes</Button>
      </template>
      <Button :disabled="busy || !recordId.trim()" @click="inspect"><SearchCode :size="16" aria-hidden="true" /> Inspect</Button>
    </template>

    <div class="grid gap-3 sm:grid-cols-2">
      <div class="field">
        <label for="inspector-sobject">SObject API name</label>
        <InputText id="inspector-sobject" v-model="sobject" class="mono" :disabled="editing" placeholder="Account" spellcheck="false" />
      </div>
      <div class="field">
        <label for="inspector-id">Salesforce record ID</label>
        <InputText id="inspector-id" v-model="recordId" class="mono" :disabled="editing" placeholder="001…" spellcheck="false" @keydown.enter="inspect" />
      </div>
    </div>

    <template v-if="record">
      <div class="flex flex-wrap items-center gap-3">
        <SearchInput v-model="search" placeholder="Filter fields…" class="min-w-64 flex-1" />
        <span class="hint"><b>{{ editableCount }}</b> editable · {{ fields.length }} described{{ describe.loading.value ? ' · loading schema' : '' }}</span>
      </div>
      <div>
        <div v-for="[key, value] in visible" :key="key" class="row-item">
          <span class="w-1/3 min-w-0">
            {{ fieldMap.get(key)?.label || key }}
            <small class="mono hint block">{{ key }} · {{ fieldMap.get(key)?.type || typeof value }}</small>
          </span>
          <div class="min-w-0 flex-1">
            <FieldInput
              v-if="editing && fieldMap.get(key)?.updateable"
              v-model="draft[key]"
              :field="fieldMap.get(key)!"
              :label="fieldMap.get(key)!.label || key"
            />
            <code v-else class="block break-words" :title="cellValue(value)">{{ cellValue(value) || 'null' }}</code>
          </div>
          <span v-if="editing && !fieldMap.get(key)?.updateable" class="badge">Read only</span>
        </div>
        <EmptyState v-if="!visible.length" title="No matching fields" text="Try a different filter." />
      </div>
    </template>
    <EmptyState v-else :icon="SearchCode" title="No record loaded" text="Enter an object API name and a Salesforce record ID, then choose Inspect." />
  </PanelCard>
</template>
