<script setup lang="ts">
import { FileArchive, Search, Upload } from '@lucide/vue';
import Button from 'primevue/button';
import { ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import PanelCard from '@/components/PanelCard.vue';
import { useNotify } from '@/composables/useNotify';
import { invalidate } from '@/composables/useResource';
import { api } from '@/lib/api';
import { bytes } from '@/lib/format';
import { useOrgStore } from '@/stores/org';

/** Upload an existing package.xml, preview source-tracking changes, or retrieve it as a ZIP. */
const store = useOrgStore();
const notify = useNotify();
const router = useRouter();
const input = ref<HTMLInputElement>();
const manifest = shallowRef<{ id: string; name: string; size: number }>();
const busy = ref<'' | 'upload' | 'preview' | 'retrieve'>('');
const result = shallowRef<unknown>();
watch(() => store.orgId, () => (result.value = undefined));

async function upload(event: Event) {
  const field = event.target as HTMLInputElement;
  const file = field.files?.[0];
  if (!file) return;
  busy.value = 'upload';
  try {
    const xml = await file.text();
    manifest.value = await api('/manifests/upload', { method: 'POST', body: JSON.stringify({ name: file.name, xml }) });
    notify.success('Manifest validated', file.name);
  } catch (error) {
    notify.error(error);
  } finally {
    busy.value = '';
    // The same file can be chosen again after it has been corrected.
    field.value = '';
  }
}

async function run(kind: 'preview' | 'retrieve') {
  if (busy.value) return;
  const org = store.orgId;
  busy.value = kind;
  try {
    if (kind === 'preview') {
      const preview = await api('/retrievals/preview', { method: 'POST', body: JSON.stringify({ org }) });
      if (org === store.orgId) result.value = preview;
    } else {
      const uploaded = manifest.value!;
      await api('/retrievals/from-manifest', { method: 'POST', body: JSON.stringify({ org, orgLabel: org, manifestId: uploaded.id }) });
      invalidate('jobs:retrievals');
      result.value = undefined;
      notify.success('Manifest retrieval started', uploaded.name, { label: 'Track it', run: () => void router.push('/history') });
    }
  } catch (error) {
    notify.error(error);
  } finally {
    busy.value = '';
  }
}
</script>

<template>
  <PanelCard title="Existing package.xml" description="Upload a Salesforce manifest, preview source-tracking changes, or retrieve it as a ZIP.">
    <template #actions><span class="badge badge-accent">Manifest workflow</span></template>
    <div class="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-control p-3">
      <FileArchive :size="20" aria-hidden="true" />
      <div class="min-w-0 flex-1">
        <b class="block truncate">{{ manifest?.name || 'Choose package.xml' }}</b>
        <small class="hint">
          {{ manifest ? `${bytes(manifest.size)} · validated locally` : 'The Salesforce Package namespace and version are validated before use' }}
        </small>
      </div>
      <Button severity="secondary" :loading="busy === 'upload'" @click="input?.click()"><Upload :size="16" aria-hidden="true" /> Select file</Button>
      <input ref="input" type="file" accept=".xml,text/xml" hidden @change="upload" />
    </div>
    <div class="flex flex-wrap gap-2">
      <Button severity="secondary" :loading="busy === 'preview'" :disabled="!!busy" @click="run('preview')">
        <Search :size="16" aria-hidden="true" /> Preview retrieve changes
      </Button>
      <Button :loading="busy === 'retrieve'" :disabled="!!busy || !manifest" @click="run('retrieve')">
        <FileArchive :size="16" aria-hidden="true" /> Retrieve uploaded manifest
      </Button>
    </div>
    <pre v-if="result" class="code-block">{{ JSON.stringify(result, null, 2) }}</pre>
  </PanelCard>
</template>
