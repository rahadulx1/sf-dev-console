<script setup lang="ts">
import { FilePlus2 } from '@lucide/vue';
import Button from 'primevue/button';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import { computed, ref } from 'vue';
import { EDITOR_TYPE_DEFS } from './types';

const props = defineProps<{ initialType: string; busy: boolean }>();
const emit = defineEmits<{ close: []; create: [type: string, fullName: string, sobject?: string] }>();

const type = ref(props.initialType);
const name = ref('');
const sobject = ref('Account');
const bundle = computed(() => EDITOR_TYPE_DEFS.find((def) => def.type === type.value)?.bundle ?? false);
const valid = computed(() => {
  const pattern = bundle.value ? /^[a-z][A-Za-z0-9_]{0,39}$/ : /^[A-Za-z][A-Za-z0-9_]{0,79}$/;
  return pattern.test(name.value) && !name.value.includes('__') && !name.value.endsWith('_');
});

function create() {
  if (valid.value && !props.busy) emit('create', type.value, name.value, type.value === 'ApexTrigger' ? sobject.value : undefined);
}
</script>

<template>
  <Dialog
    :visible="true"
    modal
    header="New component"
    :style="{ width: '32rem' }"
    :breakpoints="{ '640px': '94vw' }"
    :closable="!busy"
    :close-on-escape="!busy"
    @update:visible="emit('close')"
  >
    <div class="flex flex-col gap-3">
      <div class="field">
        <label for="new-type">Metadata type</label>
        <select id="new-type" v-model="type" class="text-input" :disabled="busy">
          <option v-for="def in EDITOR_TYPE_DEFS" :key="def.type" :value="def.type">{{ def.label }}</option>
        </select>
      </div>
      <div class="field">
        <label for="new-name">{{ bundle ? 'Component name' : 'API name' }}</label>
        <InputText id="new-name" v-model="name" autofocus class="mono" :placeholder="bundle ? 'myComponent' : 'MyClass'" spellcheck="false" :disabled="busy" @keydown.enter="create" />
        <small class="hint">{{ bundle ? 'Must start lowercase, letters and numbers only' : 'Must start with a letter; letters, numbers, and underscores' }}</small>
      </div>
      <div v-if="type === 'ApexTrigger'" class="field">
        <label for="new-sobject">sObject</label>
        <InputText id="new-sobject" v-model="sobject" class="mono" placeholder="Account" spellcheck="false" :disabled="busy" />
        <small class="hint">The object the trigger runs on</small>
      </div>
    </div>
    <template #footer>
      <Button label="Cancel" severity="secondary" :disabled="busy" @click="emit('close')" />
      <Button :disabled="!valid || busy" :loading="busy" @click="create"><FilePlus2 :size="16" aria-hidden="true" /> Create &amp; deploy</Button>
    </template>
  </Dialog>
</template>
