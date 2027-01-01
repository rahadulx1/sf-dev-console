<script setup lang="ts">
import { Box } from '@lucide/vue';
import type { Component } from 'vue';

withDefaults(defineProps<{ title: string; text?: string; icon?: Component }>(), { icon: () => Box });
</script>

<template>
  <div class="flex flex-col items-center gap-1 px-4 py-8 text-center">
    <component :is="icon" :size="24" class="text-muted" aria-hidden="true" />
    <b>{{ title }}</b>
    <p v-if="text" class="hint max-w-[56ch]">{{ text }}</p>
  </div>
</template>
