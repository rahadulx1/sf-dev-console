<script setup lang="ts">
import { ArrowRight, Boxes, Check, Search } from '@lucide/vue';
import Button from 'primevue/button';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import AppCallout from '@/components/AppCallout.vue';
import EmptyState from '@/components/EmptyState.vue';
import SearchInput from '@/components/SearchInput.vue';
import { useDebounced } from '@/composables/useDebounced';
import { fuzzySearch } from '@/lib/fuzzy';
import { CAPABILITY_GROUPS, CAPABILITY_TOTAL } from './data';

const ALL_GROUPS = 'all';

const router = useRouter();
const search = ref('');
const selected = ref(ALL_GROUPS);
const query = useDebounced(search);

const groups = computed(() =>
  (selected.value === ALL_GROUPS ? CAPABILITY_GROUPS : CAPABILITY_GROUPS.filter((group) => group.title === selected.value))
    .map((group) => ({
      ...group,
      items: fuzzySearch([...group.items], query.value, ([name, detail]) => [name, detail, group.title, group.description]),
    }))
    .filter((group) => group.items.length > 0),
);
const matches = computed(() => groups.value.reduce((total, group) => total + group.items.length, 0));
const activeGroup = computed(() => CAPABILITY_GROUPS.find((group) => group.title === selected.value));
</script>

<template>
  <header class="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 class="text-[length:var(--text-page)]">Implemented capabilities</h1>
      <p class="text-muted">Verified workflows currently available in SF Dev Console.</p>
    </div>
    <div class="flex gap-2" aria-label="Capability summary">
      <span class="badge">{{ CAPABILITY_TOTAL }} features</span>
      <span class="badge">{{ CAPABILITY_GROUPS.length }} modules</span>
      <span class="badge">18 workspaces</span>
    </div>
  </header>

  <div class="flex flex-wrap items-center gap-3">
    <SearchInput v-model="search" placeholder="Filter features, workflows, or tools…" class="min-w-72 flex-1" />
    <span class="hint">{{ query ? `${matches} matches` : 'Implementation inventory' }}</span>
  </div>

  <div class="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
    <aside class="flex flex-col gap-1" aria-label="Capability modules">
      <button type="button" class="tile" :class="{ 'is-active': selected === ALL_GROUPS }" :aria-pressed="selected === ALL_GROUPS" @click="selected = ALL_GROUPS">
        <Boxes :size="16" aria-hidden="true" />
        <span class="flex-1"><b>All capabilities</b><small>Complete product inventory</small></span>
        <span class="badge">{{ CAPABILITY_TOTAL }}</span>
      </button>
      <button
        v-for="group in CAPABILITY_GROUPS"
        :key="group.title"
        type="button"
        class="tile"
        :class="{ 'is-active': selected === group.title }"
        :aria-pressed="selected === group.title"
        @click="selected = group.title"
      >
        <component :is="group.icon" :size="16" aria-hidden="true" />
        <span class="flex-1"><b>{{ group.title }}</b><small>{{ group.description }}</small></span>
        <span class="badge">{{ group.items.length }}</span>
      </button>
    </aside>

    <section class="flex min-w-0 flex-col gap-4" aria-label="Implemented feature catalog">
      <div class="flex items-center justify-between gap-3">
        <div>
          <b class="block">{{ activeGroup?.title ?? 'Complete capability catalog' }}</b>
          <small class="hint">{{ activeGroup?.description ?? 'Browse every workflow implemented in the current application.' }}</small>
        </div>
        <span class="badge" :class="{ 'badge-accent': query }">{{ matches }} shown</span>
      </div>

      <section v-for="group in groups" :key="group.title" class="card">
        <header class="card-head">
          <div class="flex items-center gap-3">
            <component :is="group.icon" :size="18" aria-hidden="true" />
            <div><b class="block">{{ group.title }}</b><small class="hint">{{ group.description }}</small></div>
          </div>
          <div class="flex items-center gap-2">
            <span class="badge">{{ group.items.length }} features</span>
            <Button severity="secondary" text @click="router.push(`/${group.route}`)">
              {{ group.routeLabel }} <ArrowRight :size="15" aria-hidden="true" />
            </Button>
          </div>
        </header>
        <div class="overflow-x-auto">
          <table class="plain-table">
            <thead><tr><th class="w-[28%]">Feature</th><th>Implemented behavior</th><th class="w-24">Status</th></tr></thead>
            <tbody>
              <tr v-for="[name, detail] in group.items" :key="name">
                <td><b>{{ name }}</b></td>
                <td>{{ detail }}</td>
                <td><span class="badge badge-success" title="Available now"><Check :size="12" aria-hidden="true" /> Ready</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <EmptyState v-if="!groups.length" :icon="Search" title="No matching capabilities" text="Try a broader feature, workflow, Salesforce object, or tool name." />
    </section>
  </div>

  <AppCallout title="Deliberate security boundary">
    Credentials remain in Salesforce CLI. There is no arbitrary terminal endpoint, raw token exposure, or automatic destructive deployment.
    <span class="badge ml-2">CLI-owned auth</span> <span class="badge">Exact confirmations</span>
  </AppCallout>
</template>
