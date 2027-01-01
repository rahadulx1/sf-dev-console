<script setup lang="ts">
import Button from 'primevue/button';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import { ref } from 'vue';

/**
 * A destructive action gated on typing an exact phrase. The phrase is also revalidated on the
 * server, so this is a deliberate speed bump rather than the security boundary.
 */
const props = defineProps<{ title: string; phrase: string; description: string; confirmLabel: string; busy?: boolean; incomplete?: boolean }>();
const emit = defineEmits<{ confirm: [typed: string]; close: [] }>();
const typed = ref('');

function confirm() {
  if (typed.value === props.phrase && !props.busy && !props.incomplete) emit('confirm', typed.value);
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
      <pre class="code-block error-text">{{ phrase }}</pre>
      <InputText v-model="typed" autofocus fluid class="mono" :aria-label="`Type ${phrase}`" :placeholder="phrase" spellcheck="false" />
    </div>
    <template #footer>
      <Button label="Cancel" severity="secondary" :disabled="busy" @click="emit('close')" />
      <Button :label="confirmLabel" severity="danger" :loading="busy" :disabled="typed !== phrase || busy || incomplete" @click="confirm" />
    </template>
  </Dialog>
</template>
