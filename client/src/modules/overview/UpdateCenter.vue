<script setup lang="ts">
import { Check, Download, RefreshCw } from '@lucide/vue';
import Button from 'primevue/button';
import ProgressBar from 'primevue/progressbar';
import { computed, onMounted, onUnmounted, ref } from 'vue';

/** Desktop-only: hidden entirely when the preload bridge is absent (browser or dev server). */
const bridge = window.desktopUpdater;
const state = ref<DesktopUpdateState>();
let unsubscribe: (() => void) | undefined;

onMounted(() => {
  if (!bridge) return;
  void bridge.getState().then((next) => (state.value = next));
  unsubscribe = bridge.onState((next) => (state.value = next));
});
onUnmounted(() => unsubscribe?.());

const working = computed(() => ['checking', 'downloading', 'installing'].includes(state.value?.status || ''));
const label = computed(() => {
  switch (state.value?.status) {
    case 'checking': return 'Checking…';
    case 'downloading': return `Downloading ${state.value.progress ?? 0}%`;
    case 'installing': return 'Restarting…';
    default: return 'Check for updates';
  }
});

async function update() {
  if (!bridge) return;
  const checked = await bridge.check();
  if (checked.status !== 'available') return;
  const downloaded = await bridge.download();
  if (downloaded.status === 'ready') await bridge.install();
}
</script>

<template>
  <div v-if="bridge" class="card flex flex-wrap items-center gap-3 p-4">
    <component :is="state?.status === 'current' ? Check : Download" :size="20" aria-hidden="true" />
    <div class="min-w-0 flex-1">
      <b class="flex flex-wrap items-center gap-2">
        Application updates
        <span v-if="state?.currentVersion" class="badge">v{{ state.currentVersion }}</span>
        <span v-if="state?.latestVersion && state.status === 'available'" class="badge badge-accent">v{{ state.latestVersion }} available</span>
      </b>
      <small :class="state?.status === 'error' ? 'error-text' : 'hint'">
        {{ state?.message || 'Download, install, and restart from the latest GitHub Release.' }}
      </small>
      <ProgressBar v-if="state?.status === 'downloading'" :value="state.progress || 0" :show-value="false" class="mt-1 !h-1.5" />
    </div>
    <Button severity="secondary" :loading="working" @click="update"><RefreshCw :size="16" aria-hidden="true" /> {{ label }}</Button>
  </div>
</template>
