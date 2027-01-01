<script setup lang="ts">
import { ref } from 'vue';
import { useRoute } from 'vue-router';
import { NAV_GROUPS } from '@/modules/pages';
import { prefetchRoute } from '@/router';
import { useOrgStore } from '@/stores/org';

defineProps<{ collapsed?: boolean }>();
const route = useRoute();
const store = useOrgStore();
const root = ref<HTMLElement>();

function walk(event: KeyboardEvent) {
  const links = [...(root.value?.querySelectorAll<HTMLElement>('.link-item') ?? [])];
  const current = links.indexOf(document.activeElement as HTMLElement);
  if (current < 0) return;
  event.preventDefault();
  links[(current + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length].focus();
}
</script>

<template>
  <nav ref="root" aria-label="Workspaces" class="min-h-0 flex-1 overflow-y-auto px-2 py-2" @keydown.up="walk" @keydown.down="walk">
    <ul v-for="(group, index) in NAV_GROUPS" :key="group.label" class="flex flex-col gap-0.5" :class="{ 'mt-4': index }">
      <li v-if="index" class="px-3 pb-1 text-[length:var(--text-xs)] text-[color:var(--color-sidebar-muted)]">
        <span v-if="!collapsed">{{ group.label }}</span><hr v-else class="opacity-30" />
      </li>
      <li v-for="page in group.pages" :key="page.key">
        <RouterLink
          :to="`/${page.key}`"
          class="link-item"
          :class="{ active: route.name === page.key, collapsed }"
          :aria-current="route.name === page.key ? 'page' : undefined"
          :aria-label="collapsed ? page.label : undefined"
          :title="collapsed ? page.label : page.description"
          @pointerenter="prefetchRoute(page.key)"
          @focus="prefetchRoute(page.key)"
        >
          <component :is="page.icon" :size="19" class="shrink-0" aria-hidden="true" />
          <template v-if="!collapsed">
            <span class="flex-1">{{ page.label }}</span>
            <span v-if="page.key === 'metadata' && store.selectedCount" class="count">{{ store.selectedCount }}</span>
          </template>
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.link-item { position: relative; display: flex; align-items: center; gap: 12px; min-height: 36px; padding: 0 14px; border-radius: var(--radius-md); color: var(--color-sidebar-text); }
.link-item.collapsed { justify-content: center; padding: 0; }
.link-item:hover { background: var(--color-sidebar-active); }
.link-item.active { background: var(--color-sidebar-active); font-weight: var(--weight-semibold); }
.link-item.active::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 4px; border-radius: 2px; background: var(--color-accent); }
.count { padding: 0 7px; font-size: var(--text-xs); font-weight: 700; border-radius: var(--radius-pill); background: var(--brand-yellow); color: var(--brand-charcoal); }
</style>
