<script setup lang="ts">
import { Rocket, Search, ShieldCheck } from '@lucide/vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import { ref, watch } from 'vue';
import AppCallout from '@/components/AppCallout.vue';
import PanelCard from '@/components/PanelCard.vue';
import { useNotify } from '@/composables/useNotify';
import { useStored } from '@/composables/useStored';
import { api } from '@/lib/api';
import { useJobsStore } from '@/stores/jobs';
import { useOrgStore } from '@/stores/org';

const TEST_LEVELS = ['RunLocalTests', 'RunAllTestsInOrg', 'NoTestRun'];

const store = useOrgStore();
const jobs = useJobsStore();
const notify = useNotify();

const project = useStored('sf-project-path', '');
const source = useStored('sf-source-path', 'force-app');
const testLevel = ref('RunLocalTests');
const jobId = ref('');
const result = ref<unknown>();
const busy = ref('');

// A job ID belongs to the org that issued it.
watch(
  () => store.orgId,
  () => {
    jobId.value = '';
    result.value = undefined;
  },
);

async function run(kind: 'preview' | 'validate' | 'start') {
  if (busy.value) return;
  const org = store.orgId;
  busy.value = kind;
  result.value = undefined;
  try {
    const response = await api<any>(`/deploy/${kind}`, {
      method: 'POST',
      body: JSON.stringify({ org, projectPath: project.value, sourcePath: source.value, testLevel: testLevel.value }),
    });
    const id = response?.id || response?.jobId || response?.response?.id;
    // A deployment that started is tracked even if the person has moved to another org since.
    if (id && kind === 'start') {
      jobs.trackDeploy({ id, org, label: 'Deploy' });
      notify.success('Deployment started', `Job ${id}`);
    }
    if (kind === 'validate') notify.success('Validation submitted', typeof id === 'string' ? `Job ${id}` : undefined);
    if (org !== store.orgId) return;
    result.value = response;
    if (id) jobId.value = id;
  } catch (error) {
    notify.error(error);
  } finally {
    busy.value = '';
  }
}

async function job(kind: 'report' | 'quick' | 'cancel') {
  if (busy.value) return;
  const org = store.orgId;
  const id = jobId.value;
  busy.value = kind;
  try {
    const response =
      kind === 'report'
        ? await api<any>(`/deploy/${encodeURIComponent(org)}/${id}`)
        : await api<any>(`/deploy/${kind}`, { method: 'POST', body: JSON.stringify({ org, jobId: id }) });
    if (kind === 'quick') {
      jobs.trackDeploy({ id, org, label: 'Quick deploy' });
      notify.success('Quick deploy submitted', `Job ${id}`);
    }
    if (kind === 'cancel') notify.info('Cancellation requested', `Job ${id}`);
    if (org === store.orgId) result.value = response;
  } catch (error) {
    notify.error(error);
  } finally {
    busy.value = '';
  }
}
</script>

<template>
  <PanelCard title="Deployment workbench" description="Preview, validate, deploy, and monitor metadata from a local Salesforce project.">
    <template #actions><span class="badge badge-danger">Org mutation</span></template>

    <AppCallout tone="accent" title="Guarded deployment workflow">Paths must stay inside a valid Salesforce project.</AppCallout>

    <div class="grid gap-4 md:grid-cols-[2fr_1fr_1fr]">
      <div class="field">
        <label for="project-path">Salesforce project path</label>
        <InputText id="project-path" v-model="project" class="mono" placeholder="/Users/me/projects/salesforce-app" spellcheck="false" />
        <small class="hint">Directory containing sfdx-project.json</small>
      </div>
      <div class="field">
        <label for="source-path">Source path inside project</label>
        <InputText id="source-path" v-model="source" class="mono" placeholder="force-app" spellcheck="false" />
      </div>
      <div class="field">
        <label for="deploy-level">Test level</label>
        <select id="deploy-level" v-model="testLevel" class="text-input">
          <option v-for="level in TEST_LEVELS" :key="level">{{ level }}</option>
        </select>
      </div>
    </div>

    <div class="flex flex-wrap gap-2">
      <Button severity="secondary" :loading="busy === 'preview'" :disabled="!!busy || !project" @click="run('preview')">
        <Search :size="16" aria-hidden="true" /> Preview
      </Button>
      <Button severity="secondary" :loading="busy === 'validate'" :disabled="!!busy || !project" @click="run('validate')">
        <ShieldCheck :size="16" aria-hidden="true" /> Validate only
      </Button>
    </div>

    <div class="danger-zone">
      <b>Deploy to {{ store.orgId }}</b>
      <Button severity="danger" :loading="busy === 'start'" :disabled="!!busy || !project" @click="run('start')">
        <Rocket :size="16" aria-hidden="true" /> Deploy metadata
      </Button>
    </div>

    <div class="flex flex-wrap items-end gap-2">
      <div class="field min-w-64 flex-1">
        <label for="job-id">Deployment job ID</label>
        <InputText id="job-id" v-model="jobId" class="mono" placeholder="0Af…" spellcheck="false" />
      </div>
      <Button severity="secondary" :loading="busy === 'report'" :disabled="!jobId || !!busy" @click="job('report')">Check status</Button>
      <Button severity="danger" outlined :disabled="!jobId || !!busy" @click="job('cancel')">Cancel deployment</Button>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2">
      <small class="hint">Promote a successful validation to a real deployment using its job ID above.</small>
      <Button severity="secondary" :loading="busy === 'quick'" :disabled="!jobId || !!busy" @click="job('quick')">Quick deploy validated job</Button>
    </div>

    <div v-if="result" class="flex flex-col gap-2">
      <span class="badge badge-accent self-start">Result</span>
      <pre class="code-block">{{ JSON.stringify(result, null, 2) }}</pre>
    </div>
  </PanelCard>
</template>
