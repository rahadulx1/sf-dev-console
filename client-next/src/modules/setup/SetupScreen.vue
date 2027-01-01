<script setup lang="ts">
import { ArrowRight, Check, Cloud, Plus, RefreshCw, X } from '@lucide/vue';
import Button from 'primevue/button';
import { computed, ref } from 'vue';
import AuthorizeOrgDialog from '@/components/AuthorizeOrgDialog.vue';
import { orgIdOf, type Org, type SystemStatus } from '@/lib/types';

/**
 * Pre-flight screen shown until the Salesforce CLI and at least one authorized org exist.
 * It also offers authorization, so a machine with zero orgs is not a dead end.
 */
const props = defineProps<{ status?: SystemStatus; orgs: Org[]; error?: string }>();
const emit = defineEmits<{ retry: []; continue: [org: Org] }>();

const authorizing = ref(false);
const cliOk = computed(() => !!props.status?.cli.installed);
const checks = computed(() => [
  { ok: !!props.status?.node, label: 'Node.js', detail: props.status?.node || 'Checking…' },
  { ok: cliOk.value, label: 'Salesforce CLI', detail: props.status?.cli.version || props.status?.cli.error || 'Not detected' },
  {
    ok: props.orgs.length > 0,
    label: 'Authorized orgs',
    detail: props.orgs.length ? `${props.orgs.length} org${props.orgs.length === 1 ? '' : 's'} available` : 'No local orgs found',
  },
]);
</script>

<template>
  <main class="m-auto w-full max-w-xl p-6">
    <section class="card flex flex-col gap-4 p-6">
      <Cloud :size="32" class="text-[color:var(--color-link)]" aria-hidden="true" />
      <h1 class="text-[length:var(--text-page)]">Your Salesforce workflow, without the command line.</h1>
      <p class="hint">
        SF Dev Console drives the Salesforce CLI and the orgs already authorized on this device. No cloud account, no
        database, and no access tokens in the browser.
      </p>
      <ul class="flex flex-col gap-2">
        <li v-for="check in checks" :key="check.label" class="flex items-center gap-3">
          <component
            :is="check.ok ? Check : X"
            :size="18"
            :class="check.ok ? 'text-[color:var(--status-success-text)]' : 'text-[color:var(--status-danger-text)]'"
            :aria-label="check.ok ? 'Ready' : 'Missing'"
          />
          <div><b>{{ check.label }}</b><small class="hint block">{{ check.detail }}</small></div>
        </li>
      </ul>
      <div class="flex flex-wrap gap-2">
        <Button v-if="orgs.length" @click="emit('continue', orgs[0])">
          Continue as {{ orgIdOf(orgs[0]) }} <ArrowRight :size="16" aria-hidden="true" />
        </Button>
        <Button severity="secondary" :disabled="!cliOk" @click="authorizing = true">
          <Plus :size="16" aria-hidden="true" /> Authorize an org
        </Button>
        <Button severity="secondary" @click="emit('retry')"><RefreshCw :size="16" aria-hidden="true" /> Re-check</Button>
      </div>
      <p v-if="!cliOk" class="hint">
        Install the Salesforce CLI, then re-check. On macOS the launcher looks in <code>~/.local/bin</code>,
        <code>/opt/homebrew/bin</code>, and <code>/usr/local/bin</code>.
      </p>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    </section>
    <AuthorizeOrgDialog v-if="authorizing" @close="authorizing = false" @authorized="emit('retry')" />
  </main>
</template>
