<script setup lang="ts">
import Select from 'primevue/select';
import { computed } from 'vue';
import EnvBadge from '@/components/EnvBadge.vue';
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
    class="min-w-0 max-w-72 shrink"
    @update:model-value="choose"
  >
    <template #value="{ value }">
      <span class="flex min-w-0 items-center gap-2 sm:min-w-40 sm:gap-3">
        <b class="truncate">{{ value }}</b>
        <EnvBadge :sandbox="!!store.org?.isSandbox" />
      </span>
    </template>
    <template #option="{ option }">
      <span><b class="block">{{ option.id }}</b><small class="hint">{{ option.org.username }}</small></span>
    </template>
  </Select>
</template>
