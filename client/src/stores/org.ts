import { defineStore } from 'pinia';
import { computed, ref, watch } from 'vue';
import { clearResources } from '@/composables/useResource';
import { api } from '@/lib/api';
import { orgIdOf, type Org, type Selection } from '@/lib/types';

const ORG_KEY = 'sf-org';
const SELECTIONS_KEY = 'sf-selections';

function storedSelections(): Selection[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(SELECTIONS_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const useOrgStore = defineStore('org', () => {
  const orgs = ref<Org[]>([]);
  const serverChoice = ref<string>();
  const chosen = ref<string>();

  const org = computed<Org | undefined>(() => {
    const remembered = chosen.value ?? serverChoice.value ?? localStorage.getItem(ORG_KEY) ?? undefined;
    return orgs.value.find((candidate) => orgIdOf(candidate) === remembered) ?? orgs.value[0];
  });
  const orgId = computed(() => (org.value ? orgIdOf(org.value) : ''));

  function setOrgs(list: Org[], selectedOrg?: string) {
    orgs.value = list;
    serverChoice.value = selectedOrg;
  }

  async function selectOrg(next: Org) {
    const id = orgIdOf(next);
    const previous = orgId.value;
    // Neither org's cached data is valid after a switch. The new org's goes first and the old
    // one's last, so that nothing on screen is requested twice or from the org being left.
    clearResources(`org:${id}:`);
    chosen.value = id;
    localStorage.setItem(ORG_KEY, id);
    if (previous && previous !== id) clearResources(`org:${previous}:`);
    await api('/orgs/select', { method: 'POST', body: JSON.stringify({ org: id }) });
  }

  const selections = ref<Selection[]>(storedSelections());
  watch(
    selections,
    (value) => {
      try {
        localStorage.setItem(SELECTIONS_KEY, JSON.stringify(value));
      } catch {
        // A full or disabled storage must not break the application.
      }
    },
    { deep: true, flush: 'sync' },
  );
  const selectedCount = computed(() => selections.value.reduce((total, selection) => total + selection.members.length, 0));

  return { orgs, org, orgId, setOrgs, selectOrg, selections, selectedCount };
});
