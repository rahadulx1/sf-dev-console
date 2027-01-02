<script setup lang="ts">
import PageActions from '@/components/PageActions.vue';
import { FlaskConical, TriangleAlert } from '@lucide/vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import { computed, ref, shallowRef, watch } from 'vue';
import AppCallout from '@/components/AppCallout.vue';
import LoadingState from '@/components/LoadingState.vue';
import PanelCard from '@/components/PanelCard.vue';
import { useNotify } from '@/composables/useNotify';
import { api } from '@/lib/api';
import { useOrgStore } from '@/stores/org';
import TestRuns from './TestRuns.vue';

const LEVELS = [
  { value: 'RunLocalTests', label: 'Run local tests', description: 'Exclude tests from installed packages' },
  { value: 'RunAllTestsInOrg', label: 'Run all tests in org', description: 'Include managed-package tests' },
  { value: 'RunSpecifiedTests', label: 'Run specified tests', description: 'Choose test classes explicitly' },
];

const store = useOrgStore();
const notify = useNotify();
const level = ref('RunLocalTests');
const tests = ref('');
const coverage = ref(true);
const result = shallowRef<any>();
const busy = ref(false);
const running = ref(false);
watch(() => store.orgId, () => (result.value = undefined));

const summary = computed(() => result.value?.summary ?? {});
const failing = computed(() => Number(summary.value.failing) > 0);

async function run() {
  if (busy.value) return;
  const org = store.orgId;
  busy.value = true;
  try {
    const response = await api('/tests', {
      method: 'POST',
      body: JSON.stringify({
        org,
        testLevel: level.value,
        tests: tests.value.split(',').map((value) => value.trim()).filter(Boolean),
        coverage: coverage.value,
      }),
    });
    if (org !== store.orgId) return;
    result.value = response;
    notify.success('Test run complete');
  } catch (error) {
    notify.error(error);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <PageActions>
    <Button :loading="busy" :disabled="busy" @click="run"><FlaskConical :size="16" aria-hidden="true" /> Run tests</Button>
  </PageActions>

  <AppCallout v-if="running" tone="accent" :icon="TriangleAlert" title="A test run is already going in this org">
    Salesforce may reject a new run that includes tests still queued or running.
  </AppCallout>

  <PanelCard>
    <div class="flex flex-wrap items-end gap-4">
      <div class="field min-w-64">
        <span class="field-label">Test level</span>
        <Select v-model="level" :options="LEVELS" option-label="label" option-value="value" aria-label="Apex test level">
          <template #option="{ option }">
            <span><b class="block">{{ option.label }}</b><small class="hint">{{ option.description }}</small></span>
          </template>
        </Select>
      </div>
      <div v-if="level === 'RunSpecifiedTests'" class="field min-w-72 flex-1">
        <label for="test-classes">Test classes <span class="hint font-normal">Comma separated</span></label>
        <InputText id="test-classes" v-model="tests" class="mono" placeholder="AccountServiceTest, QuoteServiceTest" spellcheck="false" />
      </div>
      <label class="flex h-[var(--control-height)] items-center gap-2"><input v-model="coverage" type="checkbox" /> Collect code coverage</label>
    </div>

    <LoadingState v-if="busy" label="Tests are running. This can take several minutes…" />
    <div v-else-if="result" class="flex flex-col gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <span class="badge" :class="failing ? 'badge-danger' : 'badge-success'">{{ summary.outcome || (failing ? 'Failed' : 'Passed') }}</span>
        <span v-if="summary.testsRan !== undefined">
          {{ summary.passing ?? 0 }} passed · {{ summary.failing ?? 0 }} failed · {{ summary.skipped ?? 0 }} skipped{{ summary.testRunCoverage ? ` · ${summary.testRunCoverage} coverage` : '' }}{{ summary.testTotalTime ? ` · ${summary.testTotalTime}` : '' }}
        </span>
      </div>
      <pre class="code-block">{{ JSON.stringify(result, null, 2) }}</pre>
    </div>
  </PanelCard>

  <TestRuns @active="running = $event" />
</template>
