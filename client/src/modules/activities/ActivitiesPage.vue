<script setup lang="ts">
import PageActions from '@/components/PageActions.vue';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import { CircleCheck, CircleX } from '@lucide/vue';
import { Activity } from '@lucide/vue';
import { computed, ref } from 'vue';
import AppPagination from '@/components/AppPagination.vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import StaleBar from '@/components/StaleBar.vue';
import { useResource } from '@/composables/useResource';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import type { ActivityRecord } from '@/lib/types';
import { friendlyOperation } from './operations';

const page = ref(1);
const size = ref(25);
const activities = useResource<{ activities: ActivityRecord[] }>('local:activities', (signal) => api('/activities', { signal }), { ttl: 5_000 });
const items = computed(() => activities.data.value?.activities ?? []);
const visible = computed(() => items.value.slice((page.value - 1) * size.value, page.value * size.value));
</script>

<template>
  <PageActions>
    <span class="badge">{{ items.length }} events</span>
    <StaleBar :updated-at="activities.updatedAt.value" :refreshing="activities.loading.value" @refresh="activities.refresh" />
  </PageActions>

  <LoadingState v-if="activities.pending.value" label="Loading operation history…" />
  <template v-else-if="items.length">
    <div class="card">
      <DataTable :value="visible" data-key="id" scrollable>
        <Column header="Operation">
          <template #body="{ data }"><b>{{ friendlyOperation(data.operation) }}</b></template>
        </Column>
        <Column header="Method">
          <template #body="{ data }"><span class="mono">{{ data.method }}</span></template>
        </Column>
        <Column header="Result">
          <template #body="{ data }">
            <span class="badge" :class="data.statusCode < 400 ? 'badge-success' : 'badge-danger'">
              <component :is="data.statusCode < 400 ? CircleCheck : CircleX" :size="13" aria-hidden="true" /> {{ data.statusCode }}
            </span>
          </template>
        </Column>
        <Column header="When">
          <template #body="{ data }">{{ dateTime(data.createdAt) }}</template>
        </Column>
      </DataTable>
    </div>
    <AppPagination v-model:page="page" v-model:size="size" :total="items.length" />
  </template>
  <div v-else class="card"><EmptyState :icon="Activity" title="No operations yet" text="Your recent local activity will appear here." /></div>
</template>
