import { shallowRef } from 'vue';
import type { Component } from 'vue';
import { createRouter, createWebHashHistory } from 'vue-router';
import { PAGES, type PageKey } from '@/modules/pages';

/*
 * Hash routing, with the same addresses the React app used: #/<page>/<params>.
 * One lazy chunk per page, so the first paint carries only the shell and one page.
 */

const LOADERS: Record<PageKey, () => Promise<{ default: Component }>> = {
  overview: () => import('@/modules/overview/OverviewPage.vue'),
  metadata: () => import('@/modules/metadata/MetadataPage.vue'),
  saved: () => import('@/modules/saved/SavedPage.vue'),
  history: () => import('@/modules/history/HistoryPage.vue'),
  objects: () => import('@/modules/objects/ObjectsPage.vue'),
  query: () => import('@/modules/query/QueryPage.vue'),
  inspector: () => import('@/modules/inspector/InspectorPage.vue'),
  apex: () => import('@/modules/apex/ApexPage.vue'),
  editor: () => import('@/modules/editor/EditorPage.vue'),
  tests: () => import('@/modules/tests/TestsPage.vue'),
  logs: () => import('@/modules/logs/LogsPage.vue'),
  org: () => import('@/modules/org/OrgPage.vue'),
  limits: () => import('@/modules/limits/LimitsPage.vue'),
  packages: () => import('@/modules/packages/PackagesPage.vue'),
  deploy: () => import('@/modules/deploy/DeployPage.vue'),
  orgDeploy: () => import('@/modules/orgDeploy/OrgDeployPage.vue'),
  activities: () => import('@/modules/activities/ActivitiesPage.vue'),
  capabilities: () => import('@/modules/capabilities/CapabilitiesPage.vue'),
};

const RELOAD_FLAG = 'sf-chunk-reloaded';

/** A failed dynamic import means the window is holding chunk names from a previous build. */
const isStaleChunkError = (error: unknown) =>
  /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(String((error as Error)?.message));

/** Why the page asked for could not be loaded, for the shell to show in its place. */
export const pageError = shallowRef<Error>();

export function createAppRouter() {
  const router = createRouter({
    history: createWebHashHistory(),
    routes: [
      ...PAGES.map((page) => ({ path: `/${page.key}/:params*`, name: page.key, component: LOADERS[page.key] })),
      { path: '/:unknown(.*)*', redirect: '/overview' },
    ],
  });

  // Reload once on a stale chunk, rather than leaving the user on an empty screen.
  router.onError((error, to) => {
    if (!isStaleChunkError(error) || sessionStorage.getItem(RELOAD_FLAG)) {
      pageError.value = error as Error;
      return;
    }
    sessionStorage.setItem(RELOAD_FLAG, '1');
    window.location.assign(router.resolve(to.fullPath).href);
    window.location.reload();
  });
  router.beforeEach(() => {
    pageError.value = undefined;
  });
  router.afterEach(() => sessionStorage.removeItem(RELOAD_FLAG));

  return router;
}

const requested = new Set<PageKey>();

/** Starts downloading a page's chunk. Safe to call repeatedly, e.g. on every hover. */
export function prefetchRoute(key: PageKey) {
  if (requested.has(key)) return;
  requested.add(key);
  // A chunk that fails to prefetch is simply loaded again, and reported, on navigation.
  void LOADERS[key]().catch(() => requested.delete(key));
}
