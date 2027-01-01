<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ file: string }>();

const BY_SUFFIX: [string, string, string][] = [
  ['-meta.xml', '<>', 'xml'],
  ['.xml', '<>', 'xml'],
  ['.cls', 'AP', 'apex'],
  ['.trigger', 'TG', 'trigger'],
  ['.page', 'VF', 'vf'],
  ['.component', 'VC', 'vf'],
  ['.cmp', 'AU', 'aura'],
  ['.js', 'JS', 'js'],
  ['.html', '<>', 'html'],
  ['.css', '#', 'css'],
  ['.design', '◆', 'meta'],
  ['.auradoc', '?', 'meta'],
  ['.svg', '◆', 'meta'],
];

const kind = computed(() => BY_SUFFIX.find(([suffix]) => props.file.toLowerCase().endsWith(suffix)) ?? ['', '•', 'meta']);
</script>

<template><span class="file-chip" :class="`file-chip-${kind[2]}`">{{ kind[1] }}</span></template>
