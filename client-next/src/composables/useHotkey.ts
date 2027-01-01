import { onMounted, onUnmounted } from 'vue';

/** Registers a window-level shortcut that takes Cmd on macOS and Ctrl elsewhere. */
export function useHotkey(key: string, handler: () => void) {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key.toLowerCase() !== key.toLowerCase() || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    handler();
  };
  onMounted(() => window.addEventListener('keydown', onKeyDown));
  onUnmounted(() => window.removeEventListener('keydown', onKeyDown));
}
