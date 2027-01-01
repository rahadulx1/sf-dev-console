import { ref, watch, type Ref } from 'vue';

/** A ref kept in localStorage as JSON, in the same format the React app wrote. */
export function useStored<T>(key: string, initial: T): Ref<T> {
  let value = initial;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) value = JSON.parse(raw) as T;
  } catch {
    // An unreadable value is replaced by the default.
  }
  const stored = ref(value) as Ref<T>;
  watch(
    stored,
    (next) => {
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // A full or disabled storage must not break the application.
      }
    },
    { deep: true },
  );
  return stored;
}
