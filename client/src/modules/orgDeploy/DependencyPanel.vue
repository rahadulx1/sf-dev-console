<script setup lang="ts">
import { Plus, TriangleAlert } from '@lucide/vue';
import Button from 'primevue/button';
import { computed, onUnmounted, ref, watch } from 'vue';
import AppCallout from '@/components/AppCallout.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import { api, errorMessage } from '@/lib/api';
import type { DependencyReport, DeploymentDependency, MemberRef } from '@/lib/types';

const props = defineProps<{ compareId: string; targetOrg: string; keys: string[]; adding: boolean; executing: boolean }>();
const emit = defineEmits<{ add: [refs: MemberRef[]] }>();
const checking = defineModel<boolean>('checking', { required: true });

const report = ref<DependencyReport>();
const failure = ref('');
const ticked = ref(new Set<string>());
const skipped = ref(false);
let request: AbortController | undefined;

const keyOf = (item: MemberRef) => `${item.type} ${item.fullName}`;
const chosen = computed(() => report.value?.dependencies.filter((item) => ticked.value.has(keyOf(item))) ?? []);
const addsField = computed(() => chosen.value.some((item) => item.type === 'CustomField'));
const neededBy = (item: DeploymentDependency) => item.neededBy.map((name) => name.replace(':', ' ')).join(', ');

async function check() {
  request?.abort();
  const mine = (request = new AbortController());
  report.value = undefined;
  failure.value = '';
  skipped.value = false;
  checking.value = true;
  try {
    const answer = await api<DependencyReport>(`/org-deploy/${props.compareId}/dependencies`, {
      method: 'POST',
      body: JSON.stringify({ keys: props.keys }),
      signal: mine.signal,
    });
    // An answer for an earlier selection must not be offered for this one.
    if (mine !== request) return;
    report.value = answer;
    // Overwriting the destination's version is a choice; supplying something it lacks is not much of one.
    ticked.value = new Set(answer.dependencies.filter((item) => item.status === 'missing').map(keyOf));
  } catch (error) {
    if (mine === request) failure.value = errorMessage(error);
  } finally {
    if (mine === request) checking.value = false;
  }
}

watch(() => [props.compareId, ...props.keys].join('\n'), check, { immediate: true });
onUnmounted(() => {
  request?.abort();
  request = undefined;
  checking.value = false;
});

/** Aborting the request also stops the commands the server started for it. */
function skip() {
  request?.abort();
  request = undefined;
  checking.value = false;
  skipped.value = true;
}

function toggle(item: DeploymentDependency) {
  const next = new Set(ticked.value);
  if (!next.delete(keyOf(item))) next.add(keyOf(item));
  ticked.value = next;
}
</script>

<template>
  <PanelCard title="Dependencies" description="What your selection needs that the destination lacks, or has in a different version.">
    <template #actions>
      <Button v-if="checking" severity="secondary" @click="skip">Continue without checking</Button>
      <Button v-else severity="secondary" :disabled="adding || executing" @click="check">Check again</Button>
    </template>

    <LoadingState v-if="checking" label="Checking dependencies…" />
    <AppCallout v-else-if="skipped" tone="accent" :icon="TriangleAlert" title="Dependencies were not checked">
      The destination may be missing something your selection needs.
    </AppCallout>
    <AppCallout v-else-if="failure" tone="danger" :icon="TriangleAlert" title="The dependency check did not run">{{ failure }}</AppCallout>
    <template v-else-if="report">
      <AppCallout v-if="report.problem" tone="danger" :icon="TriangleAlert" title="The list below may be incomplete">{{ report.problem }}</AppCallout>
      <AppCallout v-if="report.truncated" tone="danger" :icon="TriangleAlert" title="The list below is incomplete">
        A component has more dependencies than Salesforce returns in one answer.
      </AppCallout>
      <AppCallout v-if="report.unavailable.length" tone="accent" :icon="TriangleAlert" title="Cannot be added from here">
        <div v-for="item in report.unavailable" :key="`${item.type}:${item.name}`">{{ item.type }} {{ item.name }}: {{ item.reason }}</div>
      </AppCallout>

      <template v-if="report.dependencies.length">
        <b>Missing or different in {{ targetOrg }} ({{ report.dependencies.length }})</b>
        <div>
          <label v-for="item in report.dependencies" :key="keyOf(item)" class="row-item">
            <input type="checkbox" :checked="ticked.has(keyOf(item))" :aria-label="keyOf(item)" :disabled="adding" @change="toggle(item)" />
            <span class="min-w-0 flex-1">
              <span class="mono block">{{ keyOf(item) }}</span>
              <small class="hint">needed by {{ neededBy(item) }}</small>
            </span>
            <span class="badge" :class="item.status === 'missing' ? 'badge-danger' : 'badge-warning'">{{ item.status === 'missing' ? 'Missing' : 'Different' }}</span>
          </label>
        </div>
        <p v-if="addsField" class="hint">Field-level security is not added. To deploy it, tick the Profiles and Permission Sets in Compare &amp; review; that also deploys their other settings.</p>
        <div>
          <Button :loading="adding" :disabled="!chosen.length || adding || executing" @click="emit('add', chosen)">
            <Plus :size="16" aria-hidden="true" /> Add and continue
          </Button>
        </div>
      </template>
      <p v-else-if="report.checked && !report.truncated" class="hint">No missing or different dependencies found. Salesforce does not record every kind of reference.</p>
    </template>
  </PanelCard>
</template>
