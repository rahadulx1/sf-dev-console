<script setup lang="ts">
import { AlertTriangle, Cloud, Menu, Moon, PanelLeftClose, PanelLeftOpen, RefreshCw, Search, Sun } from '@lucide/vue';
import Button from 'primevue/button';
import Drawer from 'primevue/drawer';
import { computed, onErrorCaptured, onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import EmptyState from '@/components/EmptyState.vue';
import { useHotkey } from '@/composables/useHotkey';
import { useNotify } from '@/composables/useNotify';
import { useStored } from '@/composables/useStored';
import { invalidate } from '@/composables/useResource';
import { pageDef, PAGES } from '@/modules/pages';
import { pageError, prefetchRoute } from '@/router';
import { useOrgStore } from '@/stores/org';
import { useThemeStore } from '@/stores/theme';
import CommandPalette from './CommandPalette.vue';
import JobStrip from './JobStrip.vue';
import NavLinks from './NavLinks.vue';
import OrgSwitcher from './OrgSwitcher.vue';

const store = useOrgStore();
const theme = useThemeStore();
const route = useRoute();
const notify = useNotify();
const definition = computed(() => pageDef(route.name));
const drawer = ref(false);
const palette = ref(false);
const failure = ref<Error>();
const heading = computed(() => {
  if (definition.value.key === 'overview') return { title: store.orgId, about: 'What has happened in this org, and where to go next.' };
  if (definition.value.key === 'capabilities') return { title: 'Implemented capabilities', about: 'Verified workflows currently available in SF Dev Console.' };
  return { title: definition.value.label, about: definition.value.description };
});
const collapsed = useStored('sf-navigation-collapsed', false);
const initials = computed(() => (store.org?.username ?? '').slice(0, 2).toUpperCase());
// The editor takes the whole workspace rather than a centred, scrolling column.
const fullHeight = computed(() => definition.value.key === 'editor');
const nextTheme = computed(() => `Switch to ${theme.theme === 'dark' ? 'light' : 'dark'} theme`);

useHotkey('k', () => (palette.value = !palette.value));
// "/" opens the same search, unless it is being typed somewhere.
function onSlash(event: KeyboardEvent) {
  if (event.key !== '/' || (event.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
  event.preventDefault();
  palette.value = true;
}
onMounted(() => window.addEventListener('keydown', onSlash));
onUnmounted(() => window.removeEventListener('keydown', onSlash));

watch(
  () => definition.value.label,
  (label) => (document.title = `${label} · SF Dev Console`),
  { immediate: true },
);
watch(
  () => route.fullPath,
  () => {
    drawer.value = false;
    failure.value = undefined;
  },
);

// One page failing must not blank the whole application.
onErrorCaptured((error, _instance, info) => {
  console.error('Page error', error);
  // A button press that fails leaves a working page behind, with whatever was typed into it.
  // Production builds describe the source as a link ending in the runtime error code.
  if (/event handler|runtime-[56]$/.test(info)) notify.error(error);
  else failure.value = error;
  return false;
});
const shown = computed(() => pageError.value ?? failure.value);
const reload = () => window.location.reload();

// Once the first page has painted, fetch the other chunks while the app is idle.
const pending = PAGES.map((page) => page.key);
const idle = (next: () => void) => setTimeout(next, 300);
(function prefetchNext() {
  const key = pending.shift();
  if (!key) return;
  prefetchRoute(key);
  idle(prefetchNext);
})();
</script>

<template>
  <div class="flex h-screen">
    <aside class="app-sidebar sidebar" :class="{ collapsed }">
      <div class="brand"><span class="mark"><Cloud :size="19" aria-hidden="true" /></span><span v-if="!collapsed">SF Dev Console</span></div>
      <NavLinks :collapsed="collapsed" />
      <button type="button" class="toggle" :aria-label="collapsed ? 'Expand navigation' : 'Collapse navigation'" @click="collapsed = !collapsed">
        <component :is="collapsed ? PanelLeftOpen : PanelLeftClose" :size="19" aria-hidden="true" />
        <span v-if="!collapsed">Collapse</span>
      </button>
    </aside>

    <Drawer v-model:visible="drawer" class="app-sidebar nav-drawer" :pt="{ root: { 'aria-label': 'Application navigation' } }">
      <template #header><span class="brand !p-0"><span class="mark"><Cloud :size="19" aria-hidden="true" /></span> SF Dev Console</span></template>
      <NavLinks />
    </Drawer>

    <div class="flex min-w-0 flex-1 flex-col">
      <header class="topbar">
        <button type="button" class="menu" aria-label="Open application navigation" :aria-expanded="drawer" @click="drawer = true">
          <Menu :size="22" aria-hidden="true" />
        </button>
        <OrgSwitcher />
        <div class="ml-auto flex shrink-0 items-center gap-1">
          <span class="badge badge-success hidden md:inline-flex" :title="`Connected as ${store.org?.username}`">{{ store.org?.connectedStatus || 'Connected' }}</span>
          <Button severity="secondary" text title="Open command palette" @click="palette = true">
            <Search :size="16" aria-hidden="true" /> <span class="sr-only sm:not-sr-only">Commands</span> <kbd class="hint hidden xl:inline">Ctrl K</kbd>
          </Button>
          <Button severity="secondary" text title="Re-read cached data for this org" aria-label="Refresh org data" @click="invalidate(`org:${store.orgId}`)">
            <RefreshCw :size="16" aria-hidden="true" />
          </Button>
          <Button severity="secondary" text :title="nextTheme" :aria-label="nextTheme" @click="theme.toggle">
            <component :is="theme.theme === 'dark' ? Sun : Moon" :size="16" aria-hidden="true" />
          </Button>
          <span class="user hidden sm:flex" :title="store.org?.username">
            <span class="avatar" aria-hidden="true">{{ initials }}</span>
            <!-- An org without an alias is already named by the picker. -->
            <span v-if="store.org?.username !== store.orgId" class="hidden max-w-[40vw] truncate xl:block">{{ store.org?.username }}</span>
          </span>
        </div>
      </header>

      <main class="min-h-0 flex-1 overflow-auto p-4 lg:p-6" :aria-label="`${definition.label} workspace`">
        <div class="mx-auto flex flex-col gap-4" :class="fullHeight ? 'h-full' : 'max-w-[1360px]'">
          <header v-if="!fullHeight" id="page-header" class="mb-2 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div class="min-w-0">
              <h1 class="text-[length:var(--text-page)]">{{ heading.title }}</h1>
              <p class="mt-1 max-w-[72ch] text-muted">{{ heading.about }}</p>
            </div>
            <div id="page-actions" class="flex flex-wrap items-center gap-2"></div>
          </header>
          <div v-if="shown" class="card">
            <EmptyState :icon="AlertTriangle" title="This page could not be displayed" :text="shown.message" />
            <div class="flex justify-center pb-6"><Button severity="secondary" label="Reload the application" @click="reload" /></div>
          </div>
          <!-- Keyed by page, so nothing from one page stays behind in the next. -->
          <RouterView v-else v-slot="{ Component }"><component :is="Component" :key="String(route.name)" /></RouterView>
        </div>
      </main>

      <JobStrip />
    </div>

    <CommandPalette v-if="palette" @close="palette = false" />
  </div>
</template>

<style scoped>
.sidebar { display: flex; flex-direction: column; flex-shrink: 0; width: var(--sidebar-width); background: var(--color-sidebar); color: var(--color-sidebar-text); }
.sidebar.collapsed { width: var(--sidebar-collapsed); }
.sidebar.collapsed .brand { justify-content: center; padding: 0; }
.mark { display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--radius-md); background: var(--color-primary); color: var(--color-on-primary); flex-shrink: 0; }
.toggle { display: flex; align-items: center; gap: 12px; margin: 4px 8px 10px; padding: 8px 14px; border-radius: var(--radius-md); color: var(--color-sidebar-muted); cursor: pointer; }
.collapsed .toggle { justify-content: center; padding: 8px 0; }
.toggle:hover { background: var(--color-sidebar-active); }
.user { align-items: center; gap: 8px; margin-left: 8px; font-weight: var(--weight-semibold); }
.avatar { display: grid; place-items: center; width: 34px; height: 34px; border-radius: var(--radius-pill); background: var(--color-sidebar); color: #fff; font-size: var(--text-xs); }
.brand { display: flex; align-items: center; gap: 10px; height: var(--header-height); padding: 0 16px; font-size: 1.125rem; font-weight: 700; color: #fff; flex-shrink: 0; }
.topbar { display: flex; align-items: center; gap: 12px; height: var(--header-height); padding: 0 24px; background: var(--color-surface); border-bottom: 1px solid var(--color-border); flex-shrink: 0; }
.menu { display: none; padding: 6px; border-radius: var(--radius-md); cursor: pointer; }
@media (max-width: 1023px) {
  .sidebar { display: none; }
  .menu { display: block; }
  .topbar { padding: 0 12px; gap: 6px; }
}
</style>

<style>
.nav-drawer.p-drawer { width: var(--sidebar-width); background: var(--color-sidebar); color: #fff; border: 0; }
.nav-drawer .p-drawer-content { display: flex; flex-direction: column; padding: 0; }
.nav-drawer .p-drawer-close-button { color: #fff; }
.nav-drawer .p-drawer-close-button:hover { background: var(--color-sidebar-active); color: #fff; }
</style>
