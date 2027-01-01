import { onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter } from 'vue';

/** A counter that advances on an interval while `active`, for elapsed-time and freshness labels. */
export function useTicker(intervalMs: number, active: MaybeRefOrGetter<boolean> = true) {
  const tick = ref(0);
  let timer: ReturnType<typeof setInterval> | undefined;
  watch(
    () => toValue(active),
    (on) => {
      clearInterval(timer);
      if (on) timer = setInterval(() => tick.value++, intervalMs);
    },
    { immediate: true },
  );
  onScopeDispose(() => clearInterval(timer));
  return tick;
}
