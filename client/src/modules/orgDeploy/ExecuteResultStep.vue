<script setup lang="ts">
import { Plus, RotateCcw } from '@lucide/vue';
import Button from 'primevue/button';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AppCallout from '@/components/AppCallout.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import PanelCard from '@/components/PanelCard.vue';
import { useNotify } from '@/composables/useNotify';
import { invalidate } from '@/composables/useResource';
import { api, errorMessage } from '@/lib/api';
import { dateTime } from '@/lib/format';
import type { MemberRef, OrgDeployRecord } from '@/lib/types';
import { missingFromFailures } from './missing';

const props = defineProps<{ record: OrgDeployRecord; submitResponse: any; adding: boolean }>();
defineEmits<{ restart: []; add: [refs: MemberRef[]] }>();

const POLL_MS = 4000;
const PENDING = new Set(['Pending', 'InProgress', 'Queued', 'Canceling']);

const notify = useNotify();
const report = ref<any>(props.submitResponse);
const status = ref<'running' | 'succeeded' | 'failed'>('running');
const log = ref([{ at: Date.now(), text: `Submitted ${props.record.mode} job${props.record.jobId ? ` ${props.record.jobId}` : ''}` }]);
const busy = ref(false);
const showRaw = ref(false);
const jobId = ref(props.record.jobId || '');
const confirming = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
// Bumped whenever polling restarts or the step closes, so a late answer is ignored.
let generation = 0;

const note = (text: string) => log.value.push({ at: Date.now(), text });

function startPolling() {
  clearTimeout(timer);
  const mine = ++generation;
  if (!jobId.value) return void note('No job ID was returned — nothing to poll.');

  const poll = async () => {
    try {
      const response = await api<any>(`/deploy/${encodeURIComponent(props.record.targetOrg)}/${jobId.value}`);
      if (mine !== generation) return;
      report.value = response;
      const done = typeof response?.done === 'boolean' ? response.done : !PENDING.has(response?.status);
      note(`Status: ${response?.status || 'Unknown'}`);
      if (done) {
        status.value = response?.success ? 'succeeded' : 'failed';
        void api(`/org-deploy/history/${props.record.id}`, { method: 'PATCH', body: JSON.stringify({ status: status.value }) })
          .then(() => invalidate('org-deploy:history'))
          .catch(() => {});
        return;
      }
    } catch (error) {
      if (mine !== generation) return;
      note(`Poll error: ${errorMessage(error)}`);
    }
    timer = setTimeout(poll, POLL_MS);
  };
  timer = setTimeout(poll, 1500);
}
onMounted(startPolling);
onUnmounted(() => {
  generation++;
  clearTimeout(timer);
});

async function cancel() {
  if (!jobId.value || busy.value) return;
  busy.value = true;
  try {
    await api('/deploy/cancel', { method: 'POST', body: JSON.stringify({ org: props.record.targetOrg, jobId: jobId.value }) });
    note('Cancellation requested');
    notify.info('Cancellation requested', `Job ${jobId.value}`);
  } catch (error) {
    notify.error(error);
  } finally {
    busy.value = false;
  }
}

async function quickDeploy() {
  if (!jobId.value || busy.value) return;
  confirming.value = false;
  busy.value = true;
  try {
    const response = await api<any>('/deploy/quick', {
      method: 'POST',
      body: JSON.stringify({ org: props.record.targetOrg, jobId: jobId.value }),
    });
    jobId.value = response?.id || response?.jobId || jobId.value;
    report.value = response;
    status.value = 'running';
    note(`Quick deploy submitted as job ${jobId.value}`);
    notify.success('Quick deploy started', `Job ${jobId.value}`);
    startPolling();
  } catch (error) {
    notify.error(error);
  } finally {
    busy.value = false;
  }
}

const list = (value: unknown): any[] => (!value ? [] : Array.isArray(value) ? value : [value]);
const testFailures = computed(() => list(report.value?.details?.runTestResult?.failures));
const absent = computed(() => (status.value === 'failed' ? missingFromFailures(list(report.value?.details?.componentFailures)) : []));
const facts = computed(() => [
  ['Components', `${report.value?.numberComponentsDeployed ?? '—'} / ${report.value?.numberComponentsTotal ?? props.record.componentCount}`],
  ['Component errors', report.value?.numberComponentErrors ?? 0],
  ['Tests run', `${report.value?.numberTestsCompleted ?? report.value?.runTestResult?.numTestsRun ?? '—'} / ${report.value?.numberTestsTotal ?? '—'}`],
  ['Test failures', report.value?.numberTestErrors ?? testFailures.value.length],
]);
const tables = computed(() =>
  [
    {
      title: 'Component failures',
      description: "Readable errors, straight from Salesforce's deploy result.",
      columns: ['Type', 'Component', 'Problem', 'Line'],
      rows: list(report.value?.details?.componentFailures).map((f) => [f.componentType, f.fullName || f.fileName, f.problem, f.lineNumber ? `${f.lineNumber}:${f.columnNumber ?? 0}` : '—']),
    },
    { title: 'Apex test failures', columns: ['Class', 'Method', 'Message'], rows: testFailures.value.map((f) => [f.name, f.methodName, f.message]) },
    { title: 'Code coverage failures', columns: ['Component', 'Message'], rows: list(report.value?.details?.runTestResult?.codeCoverageWarnings).map((w) => [w.name, w.message]) },
  ].filter((table) => table.rows.length),
);
</script>

<template>
  <ConfirmDialog
    v-if="confirming"
    title="Quick deploy"
    :description="`This deploys the validated package to ${record.targetOrg} without rerunning tests.`"
    confirm-label="Quick deploy"
    :busy="busy"
    @confirm="quickDeploy"
    @close="confirming = false"
  />

  <PanelCard
    :title="`${record.mode === 'deploy' ? 'Deployment' : 'Validation'} · ${record.sourceOrg} → ${record.targetOrg}`"
    :description="jobId ? `Job ${jobId}` : 'Submitted to Salesforce'"
  >
    <template #actions>
      <span class="badge" :class="status === 'succeeded' ? 'badge-success' : status === 'failed' ? 'badge-danger' : 'badge-accent'">{{ status }}</span>
    </template>

    <dl class="facts">
      <template v-for="[label, value] in facts" :key="label"><dt>{{ label }}</dt><dd>{{ value }}</dd></template>
    </dl>

    <AppCallout v-if="absent.length" tone="accent" :icon="Plus" title="The destination is missing something">
      Salesforce could not find {{ absent.map((ref) => `${ref.type} ${ref.fullName}`).join(', ') }}. Adding it does not submit anything.
      <div class="mt-2">
        <Button :loading="adding" :disabled="adding" @click="$emit('add', absent)">Add {{ absent.map((ref) => ref.fullName).join(', ') }} and review</Button>
      </div>
    </AppCallout>

    <div class="flex gap-2">
      <Button v-if="status === 'running' && jobId" severity="danger" outlined :disabled="busy" @click="cancel">Cancel job</Button>
      <Button v-if="status !== 'running'" severity="secondary" @click="$emit('restart')"><RotateCcw :size="16" aria-hidden="true" /> Start another deployment</Button>
    </div>

    <div v-if="status === 'succeeded' && record.mode === 'validate' && !record.targetIsSandbox && jobId" class="danger-zone">
      <div>
        <b class="block">Validation succeeded</b>
        <small>Deploy this validated package to {{ record.targetOrg }} without rerunning tests.</small>
      </div>
      <Button severity="danger" :disabled="busy" :loading="busy" @click="confirming = true">Quick deploy</Button>
    </div>

    <div>
      <div v-for="(entry, index) in log" :key="index" class="row-item">
        <b class="flex-1">{{ entry.text }}</b>
        <small class="hint">{{ dateTime(entry.at) }}</small>
      </div>
    </div>
  </PanelCard>

  <PanelCard v-for="table in tables" :key="table.title" :title="table.title" :description="table.description">
    <div class="table-scroll">
      <table class="plain-table">
        <thead><tr><th v-for="column in table.columns" :key="column">{{ column }}</th></tr></thead>
        <tbody>
          <tr v-for="(row, index) in table.rows" :key="index"><td v-for="(cell, column) in row" :key="column">{{ cell }}</td></tr>
        </tbody>
      </table>
    </div>
  </PanelCard>

  <PanelCard title="Raw Salesforce CLI output" description="For technical troubleshooting.">
    <template #actions>
      <Button severity="secondary" text :aria-expanded="showRaw" @click="showRaw = !showRaw">{{ showRaw ? 'Hide' : 'Show' }}</Button>
    </template>
    <pre v-if="showRaw" class="code-block">{{ JSON.stringify(report, null, 2) }}</pre>
  </PanelCard>
</template>
