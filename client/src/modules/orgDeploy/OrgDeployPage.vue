<script setup lang="ts">
import Button from 'primevue/button';
import { computed, ref, watch } from 'vue';
import { useNotify } from '@/composables/useNotify';
import { invalidate } from '@/composables/useResource';
import { useStored } from '@/composables/useStored';
import { api } from '@/lib/api';
import { orgIdOf, type CompareResult, type MemberRef, type OrgDeployRecord, type Selection, type TestLevel } from '@/lib/types';
import { useOrgStore } from '@/stores/org';
import { rowHolds, selectionsAdding } from './additions';
import CompareReviewStep from './CompareReviewStep.vue';
import DeploySettingsStep from './DeploySettingsStep.vue';
import ExecuteResultStep from './ExecuteResultStep.vue';
import HistoryPanel from './HistoryPanel.vue';
import { isConnected } from './orgs';
import SelectMetadataStep from './SelectMetadataStep.vue';
import SelectOrgsStep from './SelectOrgsStep.vue';

type Step = 'orgs' | 'metadata' | 'review' | 'settings' | 'result';
const STEPS: [Step, string][] = [
  ['orgs', '1 · Orgs'],
  ['metadata', '2 · Metadata'],
  ['review', '3 · Compare & review'],
  ['settings', '4 · Settings'],
  ['result', '5 · Execute & results'],
];

const store = useOrgStore();
const notify = useNotify();

const step = ref<Step>('orgs');
const sourceOrg = useStored('sf-org-deploy-source', '');
const targetOrg = useStored('sf-org-deploy-target', '');
const selections = ref<Selection[]>([]);
const comparing = ref(false);
const compare = ref<CompareResult>();
const selected = ref(new Set<string>());
const destructive = ref(new Set<string>());
const mode = ref<'validate' | 'deploy'>('validate');
const testLevel = ref<TestLevel>('RunLocalTests');
const tests = ref('');
const executing = ref(false);
const previewing = ref(false);
const preview = ref<unknown>();
const outcome = ref<{ record: OrgDeployRecord; response: any }>();

const ready = (id: string) => store.orgs.some((org) => orgIdOf(org) === id && isConnected(org));
const unlocked = computed<Record<Step, boolean>>(() => ({
  orgs: true,
  metadata: ready(sourceOrg.value) && ready(targetOrg.value) && sourceOrg.value !== targetOrg.value,
  review: !!compare.value,
  settings: !!compare.value,
  result: !!outcome.value,
}));

function discardComparison() {
  compare.value = undefined;
  preview.value = undefined;
  outcome.value = undefined;
  selected.value = new Set();
  destructive.value = new Set();
  mode.value = 'validate';
}

// A comparison describes one pair of orgs, and its component names one source org.
watch(sourceOrg, () => {
  selections.value = [];
  discardComparison();
});
watch(targetOrg, discardComparison);

const selectedTypes = computed(() => [
  ...new Set((compare.value?.rows ?? []).filter((row) => selected.value.has(row.key) || destructive.value.has(row.key)).map((row) => row.type)),
]);

const scope = () => ({ id: compare.value!.id, keys: [...selected.value], destructiveKeys: [...destructive.value], targetOrg: compare.value!.targetOrg });

// A changed selection makes the prepared preview describe a different package.
watch([selected, destructive], () => (preview.value = undefined));

async function runCompare() {
  if (comparing.value) return;
  comparing.value = true;
  try {
    const result = await api<CompareResult>('/org-deploy/compare', {
      method: 'POST',
      body: JSON.stringify({ sourceOrg: sourceOrg.value, targetOrg: targetOrg.value, selections: selections.value }),
    });
    // The orgs can be changed while a slow retrieve is still running.
    if (result.sourceOrg !== sourceOrg.value || result.targetOrg !== targetOrg.value) return;
    discardComparison();
    compare.value = result;
    selected.value = new Set(result.rows.filter((row) => row.sourceExists).map((row) => row.key));
    step.value = 'review';
    if (!result.targetAvailable) notify.info('Comparison completed with warnings', 'The target org could not be read — see the review step.');
    else notify.success('Comparison complete', `${result.rows.length} components compared`);
  } catch (error) {
    notify.error(error);
  } finally {
    comparing.value = false;
  }
}

const adding = ref(false);

/** Deploys `refs` with the current selection: compares again with them in it, keeping the other ticks. */
async function addMembers(refs: MemberRef[]) {
  const before = compare.value;
  if (!before || adding.value || comparing.value || executing.value) return;
  adding.value = true;
  try {
    const unticked = before.rows.filter((row) => row.sourceExists && !selected.value.has(row.key));
    const wanted = selectionsAdding(selections.value, unticked, refs);
    const result = await api<CompareResult>('/org-deploy/compare', {
      method: 'POST',
      body: JSON.stringify({ sourceOrg: before.sourceOrg, targetOrg: before.targetOrg, selections: wanted }),
    });
    // The orgs or the comparison may have changed while this one was being retrieved.
    if (compare.value !== before || executing.value) return;
    const known = new Set(before.rows.map((row) => row.key));
    // Adding a field brings the security files into the comparison. Deploying them changes far more
    // than that field's security, so ticking them is left to the user.
    const security = (type: string) => type === 'Profile' || type === 'PermissionSet';
    const ticks = result.rows.filter(
      (row) =>
        row.sourceExists &&
        (selected.value.has(row.key) || refs.some((ref) => rowHolds(row, ref)) || (!known.has(row.key) && !security(row.type))),
    );
    selections.value = wanted;
    compare.value = result;
    selected.value = new Set(ticks.map((row) => row.key));
    destructive.value = new Set([...destructive.value].filter((key) => result.rows.some((row) => row.key === key && row.status === 'missing-source')));
    outcome.value = undefined;
    step.value = 'settings';
    const held = (ref: MemberRef) => result.rows.some((row) => row.sourceExists && rowHolds(row, ref));
    const names = (list: MemberRef[]) => list.map((ref) => ref.fullName).join(', ');
    if (refs.some(held)) notify.success('Added to the deployment', names(refs.filter(held)));
    if (!refs.every(held)) notify.info(`Not found in ${before.sourceOrg}`, names(refs.filter((ref) => !held(ref))));
  } catch (error) {
    notify.error(error);
  } finally {
    adding.value = false;
  }
}

async function runExecute() {
  if (!compare.value || executing.value) return;
  executing.value = true;
  try {
    const result = await api<{ record: OrgDeployRecord; response: any }>('/org-deploy/deploy', {
      method: 'POST',
      body: JSON.stringify({ ...scope(), mode: mode.value, testLevel: testLevel.value, tests: tests.value.split(/[,\s]+/).filter(Boolean) }),
    });
    invalidate('org-deploy:history');
    outcome.value = result;
    step.value = 'result';
    notify.success(result.record.mode === 'deploy' ? 'Deployment started' : 'Validation submitted', result.record.jobId ? `Job ${result.record.jobId}` : undefined);
  } catch (error) {
    notify.error(error);
  } finally {
    executing.value = false;
  }
}

async function runPreview() {
  if (!compare.value || previewing.value) return;
  previewing.value = true;
  try {
    const body = JSON.stringify(scope());
    const result = await api('/org-deploy/preview', { method: 'POST', body });
    // The selection can be changed while the package is being prepared.
    if (!compare.value || JSON.stringify(scope()) !== body) return;
    preview.value = result;
    notify.success('Deployment preview complete', 'Salesforce CLI reviewed the prepared package.');
  } catch (error) {
    notify.error(error);
  } finally {
    previewing.value = false;
  }
}

function restart() {
  discardComparison();
  step.value = 'metadata';
}
</script>

<template>
  <nav class="flex flex-wrap gap-2" aria-label="Deployment steps">
    <Button v-for="[key, label] in STEPS" :key="key" :severity="step === key ? undefined : 'secondary'" :disabled="!unlocked[key]" :aria-current="step === key ? 'step' : undefined" @click="step = key">
      {{ label }}
    </Button>
  </nav>

  <SelectOrgsStep v-if="step === 'orgs'" v-model:source="sourceOrg" v-model:target="targetOrg" :orgs="store.orgs" @next="step = 'metadata'" />
  <SelectMetadataStep
    v-else-if="step === 'metadata'"
    v-model:selections="selections"
    :source-org="sourceOrg"
    :comparing="comparing"
    @back="step = 'orgs'"
    @compare="runCompare"
  />
  <CompareReviewStep
    v-else-if="step === 'review' && compare"
    v-model:selected="selected"
    v-model:destructive="destructive"
    :compare="compare"
    @back="step = 'metadata'"
    @next="step = 'settings'"
  />
  <DeploySettingsStep
    v-else-if="step === 'settings' && compare"
    v-model:mode="mode"
    v-model:test-level="testLevel"
    v-model:tests="tests"
    :compare="compare"
    :selected-count="selected.size + destructive.size"
    :destructive-count="destructive.size"
    :selected-types="selectedTypes"
    :busy="executing"
    :preview-busy="previewing"
    :preview="preview"
    :keys="[...selected]"
    :adding="adding"
    :executing="executing"
    @add="addMembers"
    @preview="runPreview"
    @back="step = 'review'"
    @execute="runExecute"
  />
  <ExecuteResultStep v-else-if="step === 'result' && outcome" :key="outcome.record.id" :record="outcome.record" :submit-response="outcome.response" :adding="adding" @restart="restart" @add="addMembers" />

  <HistoryPanel />
</template>
