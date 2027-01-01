<script setup lang="ts">
import PageActions from '@/components/PageActions.vue';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import { PackageCheck, Trash2 } from '@lucide/vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import { useNotify } from '@/composables/useNotify';
import { invalidate, useResource } from '@/composables/useResource';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import type { SavedSet } from '@/lib/types';
import { useOrgStore } from '@/stores/org';

const store = useOrgStore();
const notify = useNotify();
const router = useRouter();
const name = ref('');
const busy = ref(false);
const sets = useResource<{ savedSets: SavedSet[] }>('local:saved-sets', (signal) => api('/saved-sets', { signal }), { ttl: 30_000 });
const items = computed(() => sets.data.value?.savedSets ?? []);
const componentCount = (set: SavedSet) => set.selections.reduce((total, selection) => total + selection.members.length, 0);

async function save() {
  if (busy.value || !name.value.trim() || !store.selections.length) return;
  busy.value = true;
  try {
    await api('/saved-sets', { method: 'POST', body: JSON.stringify({ name: name.value.trim(), selections: store.selections }) });
    name.value = '';
    invalidate('local:saved-sets');
    notify.success('Selection saved', `${store.selectedCount} components`);
  } catch (error) {
    notify.error(error);
  } finally {
    busy.value = false;
  }
}

async function remove(set: SavedSet) {
  try {
    await api(`/saved-sets/${set.id}`, { method: 'DELETE' });
    invalidate('local:saved-sets');
    notify.success('Selection deleted', set.name);
  } catch (error) {
    notify.error(error);
  }
}

function load(set: SavedSet) {
  store.selections = set.selections.map((selection) => ({ type: selection.type, members: [...selection.members] }));
  notify.success('Selection loaded', set.name, { label: 'Open metadata', run: () => void router.push('/metadata') });
}
</script>

<template>
  <PageActions><span class="badge">{{ items.length }} saved</span></PageActions>

  <PanelCard>
    <div class="flex flex-wrap gap-2">
      <InputText
        v-model="name"
        class="min-w-64 flex-1"
        aria-label="Selection name"
        placeholder="Selection name (for example, Quote module)"
        @keydown.enter="save"
      />
      <Button :disabled="!name.trim() || !store.selections.length || busy" @click="save">
        <PackageCheck :size="16" aria-hidden="true" /> Save current selection ({{ store.selectedCount }})
      </Button>
    </div>
    <p v-if="!store.selections.length" class="hint">
      Nothing is selected yet.
      <Button link class="!p-0 align-baseline" label="Choose metadata components" @click="router.push('/metadata')" />
      first.
    </p>

  </PanelCard>

  <LoadingState v-if="sets.pending.value" label="Loading saved selections…" />
  <div v-else class="card">
    <DataTable v-if="items.length" :value="items" data-key="id" scrollable removable-sort>
      <Column header="Name" field="name" sortable>
        <template #body="{ data }"><b>{{ data.name }}</b></template>
      </Column>
      <Column header="Components">
        <template #body="{ data }">{{ componentCount(data) }} components</template>
      </Column>
      <Column header="Saved" field="createdAt" sortable>
        <template #body="{ data }">{{ dateTime(data.createdAt) }}</template>
      </Column>
      <Column>
        <template #header><span class="sr-only">Actions</span></template>
        <template #body="{ data }">
          <div class="flex justify-end gap-2">
            <Button severity="secondary" label="Load" @click="load(data)" />
            <Button severity="danger" text title="Delete selection" aria-label="Delete selection" @click="remove(data)">
              <Trash2 :size="16" aria-hidden="true" />
            </Button>
          </div>
        </template>
      </Column>
    </DataTable>
    <EmptyState v-else :icon="PackageCheck" title="No saved selections" text="Select metadata, give the set a name, and save it for later." />
  </div>
</template>
