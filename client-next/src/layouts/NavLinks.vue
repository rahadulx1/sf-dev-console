<script setup lang="ts">
import { ChevronRight, Search, X } from '@lucide/vue';
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useStored } from '@/composables/useStored';
import { fuzzySearch } from '@/lib/fuzzy';
import { NAV_GROUPS } from '@/modules/pages';
import { prefetchRoute } from '@/router';
import { useOrgStore } from '@/stores/org';

const route = useRoute();
const store = useOrgStore();
const query = ref('');
const expanded = useStored<Record<string, boolean>>('sf-navigation-groups', {});

const groups = computed(() => {
  if (!query.value.trim()) return NAV_GROUPS;
  return NAV_GROUPS.map((group) => ({
    ...group,
    pages: fuzzySearch(group.pages, query.value, (item) => [item.label, item.description, group.label]),
  })).filter((group) => group.pages.length > 0);
});
const isOpen = (label: string) => !!query.value.trim() || expanded.value[label] !== false;
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="search">
      <Search :size="15" aria-hidden="true" />
      <input v-model="query" placeholder="Find a workspace…" aria-label="Filter navigation destinations" autocomplete="off" />
      <button v-if="query" type="button" aria-label="Clear navigation filter" @click="query = ''"><X :size="14" /></button>
    </div>
    <nav aria-label="Workspaces" class="flex-1 overflow-y-auto px-2 pb-3">
      <section v-for="group in groups" :key="group.label">
        <button
          type="button"
          class="group-head"
          :aria-expanded="isOpen(group.label)"
          :disabled="!!query.trim()"
          @click="expanded[group.label] = !isOpen(group.label)"
        >
          <ChevronRight :size="13" :class="{ 'rotate-90': isOpen(group.label) }" aria-hidden="true" />
          {{ group.label }}
        </button>
        <div v-show="isOpen(group.label)">
          <RouterLink
            v-for="page in group.pages"
            :key="page.key"
            :to="`/${page.key}`"
            class="link-item"
            :class="{ active: route.name === page.key }"
            :aria-current="route.name === page.key ? 'page' : undefined"
            :title="page.description"
            @pointerenter="prefetchRoute(page.key)"
            @focus="prefetchRoute(page.key)"
          >
            <component :is="page.icon" :size="17" aria-hidden="true" />
            <span class="flex-1">{{ page.label }}</span>
            <span v-if="page.key === 'metadata' && store.selectedCount" class="count">{{ store.selectedCount }}</span>
          </RouterLink>
        </div>
      </section>
      <p v-if="!groups.length" class="px-3 py-4 text-[0.8125rem] text-[color:var(--color-sidebar-muted)]">
        No destinations found. Try a page, workflow, or tool name.
      </p>
    </nav>
  </div>
</template>

<style scoped>
.search { display: flex; align-items: center; gap: 8px; margin: 0 10px 8px; padding: 7px 10px; border-radius: var(--radius-md); background: var(--color-sidebar-active); color: var(--color-sidebar-muted); }
.search input { flex: 1; min-width: 0; background: transparent; color: var(--color-sidebar-text); outline: none; font-size: var(--text-sm); }
.search input::placeholder { color: var(--color-sidebar-muted); }
.search:focus-within { outline: 2px solid var(--brand-yellow); }
.group-head { display: flex; align-items: center; gap: 6px; width: 100%; padding: 12px 8px 4px; font-size: var(--text-xs); font-weight: var(--weight-semibold); text-transform: uppercase; letter-spacing: 0.04em; color: var(--color-sidebar-muted); cursor: pointer; }
.link-item { display: flex; align-items: center; gap: 10px; padding: 7px 12px; border-radius: var(--radius-md); color: var(--color-sidebar-muted); }
.link-item:hover { background: var(--color-sidebar-active); color: var(--color-sidebar-text); }
.link-item.active { background: var(--color-sidebar-active); color: var(--color-sidebar-text); box-shadow: inset 3px 0 0 var(--brand-yellow); }
.count { padding: 0 7px; font-size: var(--text-xs); font-weight: 700; border-radius: var(--radius-pill); background: var(--brand-yellow); color: var(--brand-charcoal); }
</style>
