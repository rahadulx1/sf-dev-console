<script setup lang="ts">
defineProps<{ title?: string; description?: string }>();
</script>

<template>
  <section class="card">
    <div v-if="title || $slots.actions" class="card-head">
      <div v-if="title">
        <h3 class="text-[length:var(--text-lg)]">{{ title }}</h3>
        <p v-if="description" class="hint">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="ml-auto flex flex-wrap items-center gap-2"><slot name="actions" /></div>
    </div>
    <div class="card-body flex flex-col gap-3"><slot /></div>
  </section>
</template>
