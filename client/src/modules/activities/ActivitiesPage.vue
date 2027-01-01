<script setup lang="ts">
import { Activity } from '@lucide/vue';
import { computed, ref } from 'vue';
import AppPagination from '@/components/AppPagination.vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import StaleBar from '@/components/StaleBar.vue';
import StatusRow from '@/components/StatusRow.vue';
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
  <PanelCard title="Local operation history" description="The latest API operations on this device. No credentials or command arguments are stored.">
    <template #actions>
      <span class="badge">{{ items.length }} events</span>
      <StaleBar :updated-at="activities.updatedAt.value" :refreshing="activities.loading.value" @refresh="activities.refresh" />
    </template>
    <LoadingState v-if="activities.pending.value" label="Loading operation history…" />
    <template v-else-if="items.length">
      <div>
        <StatusRow v-for="item in visible" :key="item.id" :state="item.statusCode < 400 ? 'success' : 'failed'">
          <b class="block">{{ friendlyOperation(item.operation) }}</b>
          <small class="hint"><span class="mono">{{ item.method }}</span> · {{ dateTime(item.createdAt) }}</small>
          <template #end>
            <span class="badge" :class="item.statusCode < 400 ? 'badge-success' : 'badge-danger'">{{ item.statusCode }}</span>
          </template>
        </StatusRow>
      </div>
      <AppPagination v-model:page="page" v-model:size="size" :total="items.length" />
    </template>
    <EmptyState v-else :icon="Activity" title="No operations yet" text="Your recent local activity will appear here." />
  </PanelCard>
</template>
