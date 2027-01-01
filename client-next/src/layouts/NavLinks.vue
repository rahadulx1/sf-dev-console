<script setup lang="ts">
import { ChevronRight, Search, X } from '@lucide/vue';
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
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

// The group holding the current page is never left folded away.
watch(
  () => route.name,
  (name) => {
    const label = NAV_GROUPS.find((group) => group.pages.some((page) => page.key === name))?.label;
    if (label && expanded.value[label] === false) expanded.value = { ...expanded.value, [label]: true };
  },
  { immediate: true },
);

const root = ref<HTMLDivElement>();
const input = ref<HTMLInputElement>();

// "/" jumps to the filter, unless it is being typed somewhere.
function onSlash(event: KeyboardEvent) {
  const target = event.target as HTMLElement;
  if (event.key !== '/' || target.closest('input, textarea, select, [contenteditable="true"]')) return;
  // The permanent sidebar is hidden on narrow windows, where the drawer's copy answers instead.
  if (!input.value?.offsetParent) return;
  event.preventDefault();
  input.value.focus();
}
onMounted(() => window.addEventListener('keydown', onSlash));
onUnmounted(() => window.removeEventListener('keydown', onSlash));

function walk(event: KeyboardEvent) {
  const links = [...(root.value?.querySelectorAll<HTMLElement>('.link-item') ?? [])].filter((link) => link.offsetParent);
  const current = links.indexOf(document.activeElement as HTMLElement);
  if (current < 0) return;
  event.preventDefault();
  links[(current + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length].focus();
}
</script>

<template>
  <div ref="root" class="flex min-h-0 flex-1 flex-col" @keydown.up="walk" @keydown.down="walk">
    <div class="search">
      <Search :size="15" aria-hidden="true" />
      <input ref="input" v-model="query" placeholder="Find a workspace…" aria-label="Filter navigation destinations" autocomplete="off" />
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
