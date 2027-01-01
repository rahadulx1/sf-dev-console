<script setup lang="ts">
import { Cloud, ExternalLink, FlaskConical } from '@lucide/vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import { reactive, ref } from 'vue';
import { invalidate } from '@/composables/useResource';
import { api, errorMessage } from '@/lib/api';
import AppCallout from './AppCallout.vue';

/**
 * Hands authorization to `sf org login web`. Credentials and tokens never pass through this
 * application; it only chooses the login host and the CLI's own flags.
 */
const emit = defineEmits<{ close: []; authorized: [] }>();

const form = reactive({ environment: 'production' as 'production' | 'sandbox', alias: '', browser: '', setDefault: false, setDevHub: false });
const busy = ref(false);
const error = ref('');

const environments = [
  { value: 'production', icon: Cloud, title: 'Production / Developer', host: 'login.salesforce.com' },
  { value: 'sandbox', icon: FlaskConical, title: 'Sandbox', host: 'test.salesforce.com' },
] as const;
const browsers = [
  { value: '', label: 'System default' },
  { value: 'chrome', label: 'Google Chrome' },
  { value: 'firefox', label: 'Firefox' },
  { value: 'edge', label: 'Microsoft Edge' },
];

async function authorize() {
  busy.value = true;
  error.value = '';
  try {
    await api('/orgs/authorize', {
      method: 'POST',
      body: JSON.stringify({ ...form, alias: form.alias || undefined, browser: form.browser || undefined }),
    });
    invalidate('system:orgs');
    emit('authorized');
    emit('close');
  } catch (e) {
    error.value = errorMessage(e);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <Dialog
    :visible="true"
    modal
    header="Authorize a Salesforce org"
    :style="{ width: '36rem' }"
    :breakpoints="{ '640px': '94vw' }"
    :closable="!busy"
    :close-on-escape="!busy"
    @update:visible="emit('close')"
  >
    <div class="flex flex-col gap-4">
      <p class="hint">Salesforce CLI opens a secure browser window. Credentials and tokens stay managed by the CLI.</p>

      <div class="grid grid-cols-2 gap-2">
        <button
          v-for="choice in environments"
          :key="choice.value"
          type="button"
          class="tile"
          :class="{ 'is-active': form.environment === choice.value }"
          :aria-pressed="form.environment === choice.value"
          @click="form.environment = choice.value"
        >
          <component :is="choice.icon" :size="18" aria-hidden="true" />
          <span><b>{{ choice.title }}</b><small>{{ choice.host }}</small></span>
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div class="field">
          <label for="auth-alias">Org alias <span class="hint font-normal">Recommended</span></label>
          <InputText id="auth-alias" v-model="form.alias" placeholder="dev-sandbox" spellcheck="false" />
        </div>
        <div class="field">
          <span id="auth-browser" class="field-label">Preferred browser</span>
          <Select v-model="form.browser" :options="browsers" option-label="label" option-value="value" aria-labelledby="auth-browser" />
        </div>
      </div>

      <label class="flex items-start gap-2">
        <Checkbox v-model="form.setDefault" binary />
        <span><b>Set as default org</b><small class="hint block">Used when CLI commands omit a target.</small></span>
      </label>
      <label class="flex items-start gap-2">
        <Checkbox v-model="form.setDevHub" binary />
        <span><b>Set as default Dev Hub</b><small class="hint block">Used for scratch org and package work.</small></span>
      </label>

      <AppCallout v-if="error" tone="danger" title="Authorization failed">{{ error }}</AppCallout>
      <AppCallout v-if="busy" tone="accent" title="Complete login in your browser">
        This dialog closes once Salesforce CLI confirms the authorization.
      </AppCallout>
    </div>

    <template #footer>
      <Button label="Cancel" severity="secondary" :disabled="busy" @click="emit('close')" />
      <Button :loading="busy" @click="authorize">
        <ExternalLink :size="16" aria-hidden="true" /> Open Salesforce login
      </Button>
    </template>
  </Dialog>
</template>
