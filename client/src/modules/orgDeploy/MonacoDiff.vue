<script setup lang="ts">
import * as monaco from 'monaco-editor/editor/editor.api.js';
// Vite makes this export from the ?worker suffix.
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import 'monaco-editor/features/diffEditor/register.js';
import 'monaco-editor/features/find/register.js';
import 'monaco-editor/languages/definitions/apex/register.js';
import 'monaco-editor/languages/definitions/javascript/register.js';
import 'monaco-editor/languages/definitions/xml/register.js';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useThemeStore } from '@/stores/theme';

/** Loaded only when someone opens a file comparison. `original` is the target org, `modified` the source. */
const props = defineProps<{ path: string; original: string; modified: string }>();
self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

const theme = useThemeStore();
const box = ref<HTMLDivElement>();
let editor: monaco.editor.IStandaloneDiffEditor | undefined;

function languageOf(path: string) {
  if (/\.(cls|trigger)$/.test(path)) return 'apex';
  if (/\.(xml|page|component|cmp|html)$/.test(path)) return 'xml';
  return path.endsWith('.js') ? 'javascript' : 'plaintext';
}

const monacoTheme = () => (theme.theme === 'dark' ? 'vs-dark' : 'vs');

function show() {
  const old = editor!.getModel();
  const language = languageOf(props.path);
  editor!.setModel({ original: monaco.editor.createModel(props.original, language), modified: monaco.editor.createModel(props.modified, language) });
  old?.original.dispose();
  old?.modified.dispose();
}

onMounted(() => {
  editor = monaco.editor.createDiffEditor(box.value!, {
    theme: monacoTheme(),
    readOnly: true,
    originalEditable: false,
    automaticLayout: true,
    minimap: { enabled: false },
    scrollBeyondLastLine: false,
    renderOverviewRuler: false,
    // Tab leaves the editor, so a keyboard user is never trapped.
    tabFocusMode: true,
    // The headings above name a side each, so both sides stay.
    useInlineViewWhenSpaceIsLimited: false,
    originalAriaLabel: 'File in the target org',
    modifiedAriaLabel: 'File from the source org',
    fontSize: 13,
  });
  show();
});
watch(() => [props.path, props.original, props.modified], show);
watch(() => theme.theme, () => monaco.editor.setTheme(monacoTheme()));
onBeforeUnmount(() => {
  const model = editor?.getModel();
  editor?.dispose();
  model?.original.dispose();
  model?.modified.dispose();
});
</script>

<template><div ref="box" class="h-full min-h-[320px]" /></template>
