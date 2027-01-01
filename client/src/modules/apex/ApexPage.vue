<script setup lang="ts">
import { Check, Code2, Copy, Play, X } from '@lucide/vue';
import Button from 'primevue/button';
import Dialog from 'primevue/dialog';
import { computed, ref, shallowRef, watch } from 'vue';
import PanelCard from '@/components/PanelCard.vue';
import { useHotkey } from '@/composables/useHotkey';
import { useNotify } from '@/composables/useNotify';
import { useStored } from '@/composables/useStored';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useOrgStore } from '@/stores/org';

const SAMPLE = `Account a = new Account(Name = 'Created from SF Dev Console');
insert a;
System.debug('Created account: ' + a.Id);`;

const cleanMessage = (value: string) => value.replaceAll(/\u001b\[[0-9;]*m/g, '').replace(/^Error \(\d+\):\s*/i, '').trim();

function conciseMessage(value: string) {
  const lines = cleanMessage(value).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const useful = lines.find((line) => !/^at\s|^\w*Error:\s*$|^stack trace/i.test(line)) || 'Salesforce could not execute the Apex code.';
  return useful.length > 220 ? `${useful.slice(0, 217)}…` : useful;
}

function responseError(response: any) {
  const parts = [
    response?.compileProblem,
    response?.exceptionMessage,
    response?.exceptionStackTrace,
    response?.logs,
    JSON.stringify(response, null, 2),
  ].filter((value, index, values) => typeof value === 'string' && value.trim() && values.indexOf(value) === index);
  return cleanMessage(parts.join('\n\n'));
}

const store = useOrgStore();
const notify = useNotify();
// The draft survives navigation.
const code = useStored('sf-apex-draft', SAMPLE);
const result = shallowRef<any>();
const busy = ref(false);
const fullError = ref('');
// Output belongs to the org it ran against.
watch(
  () => store.orgId,
  () => {
    result.value = undefined;
    fullError.value = '';
  },
);

const failed = computed(() => result.value && (result.value.success === false || result.value.compiled === false));
const output = computed(() =>
  typeof result.value?.logs === 'string' && result.value.logs ? result.value.logs : JSON.stringify(result.value, null, 2),
);

function showError(summary: string, full: string) {
  notify.error('Anonymous Apex failed', conciseMessage(summary), { label: 'View full message', run: () => (fullError.value = full) });
}

async function run() {
  if (busy.value || !code.value.trim()) return;
  const org = store.orgId;
  busy.value = true;
  try {
    const response = await api('/apex/execute', { method: 'POST', body: JSON.stringify({ org, code: code.value }) });
    if (org === store.orgId) result.value = response;
    if (response?.success === false || response?.compiled === false) {
      const full = responseError(response);
      showError(response?.compileProblem || response?.exceptionMessage || full, full);
    }
  } catch (error) {
    const full =
      error instanceof ApiError
        ? cleanMessage([error.message, error.details].filter(Boolean).join('\n\n'))
        : cleanMessage(errorMessage(error));
    showError(error instanceof ApiError && error.message ? error.message : full, full);
  } finally {
    busy.value = false;
  }
}
useHotkey('Enter', () => void run());

const copyError = () => void navigator.clipboard.writeText(fullError.value);
</script>

<template>
  <PanelCard title="Anonymous Apex" description="Execute an Apex script through the local Salesforce CLI.">
    <template #actions>
      <span class="hint"><kbd>⌘↵</kbd> run</span>
      <Button :loading="busy" :disabled="busy || !code.trim()" @click="run"><Play :size="16" aria-hidden="true" /> Execute</Button>
    </template>

    <textarea v-model="code" class="code-input" rows="14" spellcheck="false" aria-label="Anonymous Apex" />

    <div v-if="result" class="flex flex-col gap-2">
      <div class="flex flex-wrap items-center gap-2">
        <span class="badge" :class="failed ? 'badge-danger' : 'badge-success'">
          <component :is="failed ? X : Check" :size="12" aria-hidden="true" />
          {{ failed ? 'Failed' : 'Success' }}
        </span>
        <Button
          v-if="result.exceptionMessage || result.compileProblem"
          link
          class="!p-0 text-left"
          @click="fullError = responseError(result)"
        >
          {{ conciseMessage(result.exceptionMessage || result.compileProblem) }} · View full message
        </Button>
      </div>
      <pre class="code-block">{{ output }}</pre>
    </div>
    <p v-else class="hint flex items-center gap-1">
      <Code2 :size="12" aria-hidden="true" /> Output and debug logs appear here after execution. This runs against
      <b>{{ store.orgId }}</b> and can change org data.
    </p>
  </PanelCard>

  <Dialog
    :visible="!!fullError"
    modal
    header="Anonymous Apex error details"
    :style="{ width: '46rem' }"
    :breakpoints="{ '800px': '94vw' }"
    @update:visible="fullError = ''"
  >
    <div class="flex flex-col gap-3">
      <p class="error-text">{{ conciseMessage(fullError) }}</p>
      <pre class="code-block">{{ fullError }}</pre>
    </div>
    <template #footer>
      <Button severity="secondary" @click="copyError"><Copy :size="16" aria-hidden="true" /> Copy full message</Button>
    </template>
  </Dialog>
</template>
