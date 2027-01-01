<script setup lang="ts">
import { ShieldCheck } from '@lucide/vue';
import type { Component } from 'vue';

withDefaults(defineProps<{ title: string; tone?: 'neutral' | 'accent' | 'danger'; icon?: Component }>(), {
  tone: 'neutral',
  icon: () => ShieldCheck,
});
</script>

<template>
  <div class="callout" :class="`callout-${tone}`">
    <component :is="icon" :size="18" class="mt-0.5 shrink-0" aria-hidden="true" />
    <div class="min-w-0">
      <b>{{ title }}</b>
      <div v-if="$slots.default" class="mt-0.5 text-[0.8125rem]"><slot /></div>
    </div>
  </div>
</template>
