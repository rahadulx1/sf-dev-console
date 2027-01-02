<script setup lang="ts">
import Button from 'primevue/button';
import Dialog from 'primevue/dialog';

/** One explicit step before an action that changes an org. Cancel holds the focus, so Enter alone changes nothing. */
const props = defineProps<{ title: string; description: string; confirmLabel: string; busy?: boolean; incomplete?: boolean }>();
const emit = defineEmits<{ confirm: []; close: [] }>();

function confirm() {
  if (!props.busy && !props.incomplete) emit('confirm');
}
</script>

<template>
  <Dialog
    :visible="true"
    modal
    :header="title"
    :style="{ width: '32rem' }"
    :breakpoints="{ '640px': '94vw' }"
    :closable="!busy"
    :close-on-escape="!busy"
    @update:visible="emit('close')"
  >
    <div class="flex flex-col gap-3">
      <p class="hint">{{ description }}</p>
      <slot />
    </div>
    <template #footer>
      <Button label="Cancel" severity="secondary" autofocus :disabled="busy" @click="emit('close')" />
      <Button :label="confirmLabel" severity="danger" :loading="busy" :disabled="busy || incomplete" @click="confirm" />
    </template>
  </Dialog>
</template>
