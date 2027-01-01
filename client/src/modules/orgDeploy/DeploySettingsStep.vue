<script setup lang="ts">
import { ArrowLeft, Rocket, Search, ShieldCheck } from '@lucide/vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import AppCallout from '@/components/AppCallout.vue';
import PanelCard from '@/components/PanelCard.vue';
import type { CompareResult, MemberRef, TestLevel } from '@/lib/types';
import { ref } from 'vue';
import DependencyPanel from './DependencyPanel.vue';

defineProps<{
  compare: CompareResult;
  selectedCount: number;
  destructiveCount: number;
  selectedTypes: string[];
  busy: boolean;
  previewBusy: boolean;
  preview: unknown;
  keys: string[];
  adding: boolean;
  executing: boolean;
}>();
defineEmits<{ preview: []; back: []; execute: []; add: [refs: MemberRef[]] }>();
// Nothing is submitted before the list of what it depends on has been seen.
const checking = ref(false);
const mode = defineModel<'validate' | 'deploy'>('mode', { required: true });
const testLevel = defineModel<TestLevel>('testLevel', { required: true });
const tests = defineModel<string>('tests', { required: true });

const TEST_LEVELS = [
  { value: 'NoTestRun', label: 'No test run (deploy only)' },
  { value: 'RunSpecifiedTests', label: 'Run specified tests' },
  { value: 'RunLocalTests', label: 'Run local tests' },
  { value: 'RunAllTestsInOrg', label: 'Run all tests in org' },
];
</script>

<template>
  <PanelCard title="Deployment review" description="Confirm the scope before choosing how to run it.">
    <dl class="facts">
      <dt>Source org</dt><dd>{{ compare.sourceOrg }}</dd>
      <dt>Target org</dt><dd>{{ compare.targetOrg }}</dd>
      <dt>Selected components</dt><dd>{{ selectedCount }}</dd>
      <dt>Metadata types</dt><dd>{{ selectedTypes.length }}</dd>
      <dt>Explicit deletions</dt><dd :class="{ 'error-text': destructiveCount }">{{ destructiveCount }}</dd>
    </dl>
    <div class="flex flex-wrap gap-1">
      <span v-for="type in selectedTypes" :key="type" class="badge">{{ type }}</span>
    </div>
  </PanelCard>

  <PanelCard title="Prepared package preview" description="Inspect the exact regular and destructive manifests that will be submitted to Salesforce.">
    <template #actions>
      <Button severity="secondary" :loading="previewBusy" :disabled="busy || previewBusy" @click="$emit('preview')">
        <Search :size="16" aria-hidden="true" /> {{ preview ? 'Refresh preview' : 'Run preview' }}
      </Button>
    </template>
    <pre v-if="preview" class="code-block">{{ JSON.stringify(preview, null, 2) }}</pre>
  </PanelCard>

  <DependencyPanel v-model:checking="checking" :compare-id="compare.id" :target-org="compare.targetOrg" :keys="keys" :adding="adding" :executing="executing" @add="(refs) => $emit('add', refs)" />

  <PanelCard title="Mode" description="Validation never commits anything to the target org. Deployment does.">
    <div class="flex flex-wrap gap-2">
      <Button :severity="mode === 'validate' ? undefined : 'secondary'" :aria-pressed="mode === 'validate'" @click="mode = 'validate'">
        <ShieldCheck :size="16" aria-hidden="true" /> Validate only
      </Button>
      <Button severity="danger" :outlined="mode !== 'deploy'" :aria-pressed="mode === 'deploy'" @click="mode = 'deploy'">
        <Rocket :size="16" aria-hidden="true" /> Deploy for real
      </Button>
    </div>

    <div class="flex flex-wrap items-start gap-4">
      <div class="field min-w-64">
        <span class="field-label">Apex test level</span>
        <Select v-model="testLevel" :options="TEST_LEVELS" option-label="label" option-value="value" aria-label="Deployment Apex test level" />
      </div>
      <div v-if="testLevel === 'RunSpecifiedTests'" class="field min-w-72 flex-1">
        <label for="deploy-tests">Apex test classes</label>
        <InputText id="deploy-tests" v-model="tests" class="mono" placeholder="MyClassTest, OtherClassTest" spellcheck="false" />
        <small class="hint">Comma or space separated class names</small>
      </div>
    </div>

    <div v-if="mode === 'deploy'" class="danger-zone">
      <div>
        <b class="block">Deploy to {{ compare.targetOrg }}</b>
        <small v-if="destructiveCount">This deployment will delete {{ destructiveCount }} target component{{ destructiveCount === 1 ? '' : 's' }}.</small>
      </div>
      <Button severity="danger" :loading="busy" :disabled="busy || checking || adding" @click="$emit('execute')"><Rocket :size="16" aria-hidden="true" /> Deploy metadata</Button>
    </div>
    <AppCallout v-else tone="accent" title="Validation is non-mutating">
      This submits a check-only deployment to Salesforce. Nothing is saved to {{ compare.targetOrg }}.
      <div class="mt-2"><Button :loading="busy" :disabled="busy || checking || adding" @click="$emit('execute')"><ShieldCheck :size="16" aria-hidden="true" /> Run validation</Button></div>
    </AppCallout>
  </PanelCard>

  <div>
    <Button severity="secondary" :disabled="busy" @click="$emit('back')"><ArrowLeft :size="16" aria-hidden="true" /> Back to review</Button>
  </div>
</template>
