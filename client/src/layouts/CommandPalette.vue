<script setup lang="ts">
import { Cloud, ExternalLink, Moon, RefreshCw, Sun } from '@lucide/vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import { computed, nextTick, ref, watch, type Component } from 'vue';
import { useRouter } from 'vue-router';
import { useNotify } from '@/composables/useNotify';
import { invalidate } from '@/composables/useResource';
import { api, orgPath } from '@/lib/api';
import { fuzzySearch } from '@/lib/fuzzy';
import { orgIdOf } from '@/lib/types';
import { PAGES } from '@/modules/pages';
import { useOrgStore } from '@/stores/org';
import { useThemeStore } from '@/stores/theme';

const emit = defineEmits<{ close: [] }>();
const GROUP_ORDER = ['Pages', 'Orgs', 'Actions'] as const;

interface Command {
  id: string;
  group: (typeof GROUP_ORDER)[number];
  label: string;
  hint?: string;
  icon: Component;
  run: () => void;
}

const router = useRouter();
const store = useOrgStore();
const theme = useThemeStore();
const notify = useNotify();
const query = ref('');
const active = ref(0);
const list = ref<HTMLElement>();

const commands = computed<Command[]>(() => [
  ...PAGES.map((page): Command => ({
    id: `page:${page.key}`,
    group: 'Pages',
    label: page.label,
    hint: page.description,
    icon: page.icon,
    run: () => void router.push(`/${page.key}`),
  })),
  ...store.orgs
    .filter((candidate) => orgIdOf(candidate) !== store.orgId)
    .map((candidate): Command => ({
      id: `org:${orgIdOf(candidate)}`,
      group: 'Orgs',
      label: `Switch to ${orgIdOf(candidate)}`,
      hint: candidate.username,
      icon: Cloud,
      run: () => void store.selectOrg(candidate),
    })),
  {
    id: 'action:open-org',
    group: 'Actions',
    label: 'Open Salesforce in a browser',
    hint: store.orgId,
    icon: ExternalLink,
    run: () => {
      const org = store.orgId;
      api(`${orgPath(org)}/open`, { method: 'POST' })
        .then(() => notify.success('Opening Salesforce', org))
        .catch((error) => notify.error(error));
    },
  },
  {
    id: 'action:refresh',
    group: 'Actions',
    label: 'Refresh cached org data',
    hint: 'Re-reads everything for this org',
    icon: RefreshCw,
    run: () => {
      invalidate(`org:${store.orgId}`);
      notify.info('Refreshing org data');
    },
  },
  {
    id: 'action:theme',
    group: 'Actions',
    label: theme.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
    icon: theme.theme === 'dark' ? Sun : Moon,
    run: theme.toggle,
  },
]);

// Ranked by fuzzy score, then re-grouped so each heading appears exactly once.
const results = computed(() => {
  const ranked = fuzzySearch(commands.value, query.value, (command) => [command.label, command.hint ?? '', command.group]).slice(0, 40);
  return GROUP_ORDER.flatMap((group) => ranked.filter((command) => command.group === group));
});

watch(query, () => (active.value = 0));
watch(active, () => nextTick(() => list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })));

function run(command?: Command) {
  command?.run();
  emit('close');
}

function move(step: 1 | -1) {
  const count = results.value.length;
  if (count) active.value = (active.value + step + count) % count;
}
</script>

<template>
  <Dialog :visible="true" modal :show-header="false" dismissable-mask position="top" :style="{ width: '36rem' }" :breakpoints="{ '640px': '94vw' }" @update:visible="emit('close')">
    <div class="pt-4">
      <InputText
        v-model="query"
        autofocus
        fluid
        aria-label="Command palette search"
        placeholder="Search pages, orgs, and actions…"
        spellcheck="false"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter.prevent="run(results[active])"
        @keydown.esc="emit('close')"
      />
      <div ref="list" class="mt-2 max-h-96 overflow-y-auto" role="listbox" aria-label="Commands">
        <template v-for="(command, index) in results" :key="command.id">
          <div v-if="command.group !== results[index - 1]?.group" class="hint px-2 pt-2 pb-1 text-xs font-semibold uppercase">{{ command.group }}</div>
          <button
            type="button"
            role="option"
            class="flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-left"
            :class="{ 'bg-canvas': index === active }"
            :aria-selected="index === active"
            @mouseenter="active = index"
            @click="run(command)"
          >
            <component :is="command.icon" :size="16" aria-hidden="true" />
            <span>{{ command.label }}</span>
            <small v-if="command.hint" class="hint ml-auto truncate">{{ command.hint }}</small>
          </button>
        </template>
        <p v-if="!results.length" class="hint px-2 py-4">No matching command</p>
      </div>
    </div>
  </Dialog>
</template>
