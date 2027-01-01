import { customRef, onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue';

/** Delays a value so fuzzy scoring over thousands of entries runs once the typing pauses. */
export function useDebounced<T>(source: MaybeRefOrGetter<T>, delay = 120): Ref<T> {
  const debounced = ref(toValue(source)) as Ref<T>;
  let timer: ReturnType<typeof setTimeout> | undefined;
  watch(
    () => toValue(source),
    (value) => {
      clearTimeout(timer);
      timer = setTimeout(() => (debounced.value = value), delay);
    },
  );
  onScopeDispose(() => clearTimeout(timer));
  return debounced;
}
