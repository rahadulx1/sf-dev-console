<script setup lang="ts">
import { AlertTriangle, Cloud, Menu, Moon, RefreshCw, Search, Sun } from '@lucide/vue';
import Button from 'primevue/button';
import Drawer from 'primevue/drawer';
import { computed, onErrorCaptured, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import EmptyState from '@/components/EmptyState.vue';
import { useHotkey } from '@/composables/useHotkey';
import { useNotify } from '@/composables/useNotify';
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
// These pages draw their own heading, or have no room for one.
const ownHeading = computed(() => ['overview', 'capabilities', 'editor'].includes(definition.value.key));
// The editor takes the whole workspace rather than a centred, scrolling column.
const fullHeight = computed(() => definition.value.key === 'editor');
const nextTheme = computed(() => `Switch to ${theme.theme === 'dark' ? 'light' : 'dark'} theme`);

useHotkey('k', () => (palette.value = !palette.value));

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
    <aside class="app-sidebar sidebar">
      <div class="brand"><Cloud :size="26" aria-hidden="true" /> SF Dev Console</div>
      <NavLinks />
    </aside>

    <Drawer v-model:visible="drawer" class="app-sidebar nav-drawer" :pt="{ root: { 'aria-label': 'Application navigation' } }">
      <template #header><span class="brand !p-0"><Cloud :size="26" aria-hidden="true" /> SF Dev Console</span></template>
      <NavLinks />
    </Drawer>

    <div class="flex min-w-0 flex-1 flex-col">
      <header class="topbar">
        <button type="button" class="menu" aria-label="Open application navigation" :aria-expanded="drawer" @click="drawer = true">
          <Menu :size="22" aria-hidden="true" />
        </button>
        <OrgSwitcher />
        <span class="mono hint hidden truncate md:block" :title="store.org?.username">{{ store.org?.username }}</span>
        <div class="ml-auto flex items-center gap-1">
          <span class="badge badge-success hidden md:inline-flex" :title="`Connected as ${store.org?.username}`">{{ store.org?.connectedStatus || 'Connected' }}</span>
          <Button severity="secondary" text title="Open command palette" @click="palette = true">
            <Search :size="16" aria-hidden="true" /> Commands <kbd class="hint">Ctrl K</kbd>
          </Button>
          <Button severity="secondary" text title="Re-read cached data for this org" aria-label="Refresh org data" @click="invalidate(`org:${store.orgId}`)">
            <RefreshCw :size="16" aria-hidden="true" />
          </Button>
          <Button severity="secondary" text :title="nextTheme" :aria-label="nextTheme" @click="theme.toggle">
            <component :is="theme.theme === 'dark' ? Sun : Moon" :size="16" aria-hidden="true" />
          </Button>
        </div>
      </header>

      <main class="min-h-0 flex-1 overflow-auto p-4 lg:p-6" :aria-label="`${definition.label} workspace`">
        <div class="mx-auto flex flex-col gap-4" :class="fullHeight ? 'h-full' : 'max-w-[1360px]'">
          <header v-if="!ownHeading">
            <h1 class="text-[length:var(--text-page)]">{{ definition.label }}</h1>
            <p class="text-muted">{{ definition.description }}</p>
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
.brand { display: flex; align-items: center; gap: 10px; height: var(--header-height); padding: 0 16px; font-size: 1.05rem; font-weight: 700; color: #fff; flex-shrink: 0; }
.topbar { display: flex; align-items: center; gap: 12px; height: var(--header-height); padding: 0 24px; background: var(--color-surface); border-bottom: 1px solid var(--color-border); flex-shrink: 0; }
.menu { display: none; padding: 6px; border-radius: var(--radius-md); cursor: pointer; }
@media (max-width: 1023px) {
  .sidebar { display: none; }
  .menu { display: block; }
  .topbar { padding: 0 16px; }
}
</style>

<style>
.nav-drawer.p-drawer { width: var(--sidebar-width); background: var(--color-sidebar); color: #fff; border: 0; }
.nav-drawer .p-drawer-content { display: flex; flex-direction: column; padding: 0; }
.nav-drawer .p-drawer-close-button { color: #fff; }
.nav-drawer .p-drawer-close-button:hover { background: var(--color-sidebar-active); color: #fff; }
</style>
