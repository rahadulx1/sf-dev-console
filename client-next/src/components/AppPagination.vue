<script setup lang="ts">
import Button from 'primevue/button';
import Select from 'primevue/select';
import { computed } from 'vue';

const page = defineModel<number>('page', { required: true });
const size = defineModel<number>('size', { required: true });
const props = defineProps<{ total: number }>();

const pages = computed(() => Math.max(1, Math.ceil(props.total / size.value)));
const current = computed(() => Math.min(page.value, pages.value));
const range = computed(() =>
  props.total ? `${(current.value - 1) * size.value + 1}–${Math.min(current.value * size.value, props.total)} of ${props.total}` : '0 items',
);
const sizes = [10, 25, 50, 100].map((value) => ({ value, label: `${value} / page` }));

function resize(next: number) {
  size.value = next;
  page.value = 1;
}
</script>

<template>
  <div class="flex flex-wrap items-center justify-end gap-2 text-[0.8125rem]">
    <span class="hint mr-auto">{{ range }}</span>
    <Select :model-value="size" :options="sizes" option-label="label" option-value="value" aria-label="Rows per page" @update:model-value="resize" />
    <Button severity="secondary" label="Previous" :disabled="current <= 1" @click="page = current - 1" />
    <b>{{ current }} / {{ pages }}</b>
    <Button severity="secondary" label="Next" :disabled="current >= pages" @click="page = current + 1" />
  </div>
</template>
