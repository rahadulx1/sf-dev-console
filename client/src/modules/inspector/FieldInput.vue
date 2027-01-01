<script setup lang="ts">
import type { SalesforceField } from '@/lib/types';

/** Renders the control appropriate to the described Salesforce field type. */
const model = defineModel<any>();
const props = defineProps<{ field: SalesforceField; label: string }>();

const NUMERIC = ['double', 'currency', 'percent', 'integer', 'long'];
const type = NUMERIC.includes(props.field.type) ? 'number' : props.field.type === 'date' ? 'date' : 'text';

function enter(event: Event) {
  const value = (event.target as HTMLInputElement).value;
  model.value = type === 'number' && value !== '' ? Number(value) : value;
}
</script>

<template>
  <label v-if="field.type === 'boolean'" class="flex items-center gap-2">
    <input
      type="checkbox"
      :aria-label="label"
      :checked="model === true || model === 'true'"
      @change="model = ($event.target as HTMLInputElement).checked"
    />
    {{ model === true || model === 'true' ? 'True' : 'False' }}
  </label>
  <select v-else-if="field.picklistValues?.length" class="text-input" :aria-label="label" :value="model ?? ''" @change="enter">
    <option value="">— None —</option>
    <option v-for="option in field.picklistValues.filter((entry) => entry.active)" :key="option.value" :value="option.value">
      {{ option.label }}
    </option>
  </select>
  <textarea v-else-if="field.type === 'textarea'" class="text-input" rows="3" :aria-label="label" :value="model ?? ''" @input="enter" />
  <input v-else class="text-input" :type="type" :aria-label="label" :value="model ?? ''" :maxlength="field.length || undefined" @input="enter" />
</template>
