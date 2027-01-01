<script setup lang="ts">
/** Outlined, and red for production: the one thing to notice before changing an org. */
defineProps<{ sandbox: boolean }>();
</script>

<template>
  <span class="env" :class="sandbox ? 'sandbox' : 'production'">{{ sandbox ? 'Sandbox' : 'Production' }}</span>
</template>

<style scoped>
.env { display: inline-block; padding: 0 6px; border: 1px solid currentColor; border-radius: var(--radius-sm); font-size: var(--text-xs); font-weight: var(--weight-semibold); line-height: 1.5; white-space: nowrap; }
.production { color: var(--status-danger-text); }
.sandbox { color: var(--status-info-text); }
</style>
