<script setup lang="ts">
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import { Search } from '@lucide/vue';

const model = defineModel<string>({ required: true });
defineProps<{ placeholder: string }>();
</script>

<template>
  <IconField>
    <InputIcon><Search :size="15" aria-hidden="true" /></InputIcon>
    <InputText v-model="model" fluid :placeholder="placeholder" :aria-label="placeholder.replace('…', '')" spellcheck="false" />
  </IconField>
</template>
