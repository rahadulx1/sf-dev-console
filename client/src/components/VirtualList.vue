<script setup lang="ts" generic="T">
import { computed, ref, watch } from 'vue';

/**
 * Fixed-height windowing for the long lists this application produces — a metadata type can
 * hold thousands of components, and rendering every checkbox made search feel frozen.
 * Below `threshold` items everything renders normally, so short lists keep native behaviour.
 */
const props = withDefaults(defineProps<{ items: T[]; itemHeight: number; height: number; overscan?: number; threshold?: number; resetKey?: string }>(), {
  overscan: 8,
  threshold: 60,
});
defineSlots<{ default(slot: { item: T; index: number }): unknown; empty(): unknown }>();

const container = ref<HTMLDivElement>();
const scrollTop = ref(0);
const virtual = computed(() => props.items.length > props.threshold);
const start = computed(() => (virtual.value ? Math.max(0, Math.floor(scrollTop.value / props.itemHeight) - props.overscan) : 0));
const end = computed(() =>
  virtual.value
    ? Math.min(props.items.length, start.value + Math.ceil(props.height / props.itemHeight) + props.overscan * 2)
    : props.items.length,
);

// A new list (a different type expanded, or a new search) starts from the top. Lists whose rows
// expand in place pass a `resetKey`, so that expanding one does not lose the scroll position.
watch(
  () => props.resetKey ?? props.items,
  () => {
    scrollTop.value = 0;
    if (container.value) container.value.scrollTop = 0;
  },
);
</script>

<template>
  <slot v-if="!items.length" name="empty" />
  <div v-else ref="container" class="overflow-y-auto" :style="{ maxHeight: `${height}px` }" @scroll="scrollTop = ($event.target as HTMLElement).scrollTop">
    <div :style="virtual ? { height: `${items.length * itemHeight}px`, position: 'relative' } : undefined">
      <div :style="virtual ? { transform: `translateY(${start * itemHeight}px)` } : undefined">
        <slot v-for="(item, offset) in items.slice(start, end)" :item="item" :index="start + offset" />
      </div>
    </div>
  </div>
</template>
