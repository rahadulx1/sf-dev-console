import { defineStore } from 'pinia';
import { ref, watch } from 'vue';

export type Theme = 'dark' | 'light';

const STORAGE_KEY = 'sf-theme';

/** Dark is the primary theme, so anything other than a stored "light" opens dark. */
const stored = (): Theme => (localStorage.getItem(STORAGE_KEY) === 'light' ? 'light' : 'dark');

export const useThemeStore = defineStore('theme', () => {
  const theme = ref<Theme>(stored());

  watch(
    theme,
    (value) => {
      document.documentElement.dataset.theme = value;
      localStorage.setItem(STORAGE_KEY, value);
    },
    { immediate: true, flush: 'sync' },
  );

  function toggle() {
    theme.value = theme.value === 'dark' ? 'light' : 'dark';
  }

  return { theme, toggle };
});
