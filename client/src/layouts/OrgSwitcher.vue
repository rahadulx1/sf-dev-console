<script setup lang="ts">
import { Cloud } from '@lucide/vue';
import Select from 'primevue/select';
import { computed } from 'vue';
import { orgIdOf } from '@/lib/types';
import { useOrgStore } from '@/stores/org';

const store = useOrgStore();

const groups = computed(() => {
  const sorted = [...store.orgs].sort((left, right) => orgIdOf(left).localeCompare(orgIdOf(right)));
  return [
    { label: 'Production orgs', items: sorted.filter((org) => !org.isSandbox) },
    { label: 'Sandbox orgs', items: sorted.filter((org) => org.isSandbox) },
  ]
    .filter((group) => group.items.length)
    .map((group) => ({ ...group, items: group.items.map((org) => ({ id: orgIdOf(org), org })) }));
});

function choose(id: string) {
  const next = store.orgs.find((org) => orgIdOf(org) === id);
  if (next && id !== store.orgId) void store.selectOrg(next);
}
</script>

<template>
  <Select
    :model-value="store.orgId"
    :options="groups"
    option-group-label="label"
    option-group-children="items"
    option-label="id"
    option-value="id"
    aria-label="Switch active org"
    :title="`${store.orgId} · ${store.org?.username}`"
    class="max-w-72"
    @update:model-value="choose"
  >
    <template #value="{ value }">
      <span class="flex items-center gap-2">
        <Cloud :size="16" aria-hidden="true" />
        <b class="truncate">{{ value }}</b>
        <span class="badge" :class="store.org?.isSandbox ? '' : 'badge-accent'">{{ store.org?.isSandbox ? 'Sandbox' : 'Production' }}</span>
      </span>
    </template>
    <template #option="{ option }">
      <span><b class="block">{{ option.id }}</b><small class="hint">{{ option.org.username }}</small></span>
    </template>
  </Select>
</template>
