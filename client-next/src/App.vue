<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, errorMessage } from '@/lib/api';
import type { SystemStatus } from '@/lib/types';

const text = ref('Connecting…');
onMounted(async () => {
  try {
    const status = await api<SystemStatus>('/system/status');
    text.value = status.cli.version ?? status.cli.error ?? 'Salesforce CLI not found';
  } catch (error) {
    text.value = errorMessage(error);
  }
});
</script>

<template><p>{{ text }}</p></template>
