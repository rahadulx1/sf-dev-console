<script setup lang="ts">
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete';
import {
  copyLineDown, copyLineUp, defaultKeymap, deleteLine, history, historyKeymap, indentLess, indentMore, indentWithTab,
  moveLineDown, moveLineUp, toggleBlockComment, toggleComment,
} from '@codemirror/commands';
import { bracketMatching, foldGutter, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, type KeyBinding } from '@codemirror/view';
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { editorHighlightStyle, editorTheme } from './editorTheme';
import { languageExtension, type EditorLanguage } from './language';
import { createVsCodeSearchPanel } from './searchPanel';

/** Mounted once per open tab (keyed by the caller), so `value` and `language` are read on creation only. */
const props = defineProps<{ value: string; language: EditorLanguage; wordWrap?: boolean; fontSize: number }>();
const emit = defineEmits<{ change: [value: string]; save: [] }>();

/** The handful of VS Code shortcuts CodeMirror's own keymaps don't already cover. */
const vscodeKeymap: KeyBinding[] = [
  { key: 'Mod-/', run: toggleComment, preventDefault: true },
  { key: 'Shift-Alt-a', run: toggleBlockComment, preventDefault: true },
  { key: 'Alt-ArrowUp', run: moveLineUp, preventDefault: true },
  { key: 'Alt-ArrowDown', run: moveLineDown, preventDefault: true },
  { key: 'Shift-Alt-ArrowUp', run: copyLineUp, preventDefault: true },
  { key: 'Shift-Alt-ArrowDown', run: copyLineDown, preventDefault: true },
  { key: 'Mod-Shift-k', run: deleteLine, preventDefault: true },
  { key: 'Mod-]', run: indentMore, preventDefault: true },
  { key: 'Mod-[', run: indentLess, preventDefault: true },
];

const host = ref<HTMLDivElement>();
const wrap = new Compartment();
const font = new Compartment();
const wrapping = () => (props.wordWrap ? EditorView.lineWrapping : []);
const fontTheme = () => EditorView.theme({ '&': { fontSize: `${props.fontSize}px` } });
let view: EditorView | undefined;

onMounted(() => {
  view = new EditorView({
    parent: host.value,
    state: EditorState.create({
      doc: props.value,
      extensions: [
        lineNumbers(),
        foldGutter(),
        wrap.of(wrapping()),
        history(),
        bracketMatching(),
        closeBrackets(),
        indentOnInput(),
        highlightActiveLine(),
        highlightActiveLineGutter(),
        highlightSelectionMatches(),
        search({ top: true, createPanel: createVsCodeSearchPanel }),
        editorTheme,
        font.of(fontTheme()),
        syntaxHighlighting(editorHighlightStyle, { fallback: true }),
        autocompletion(),
        keymap.of([
          { key: 'Mod-s', preventDefault: true, run: () => (emit('save'), true) },
          ...closeBracketsKeymap,
          ...vscodeKeymap,
          ...defaultKeymap,
          ...historyKeymap,
          ...completionKeymap,
          ...searchKeymap,
          indentWithTab,
        ]),
        ...languageExtension(props.language),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) emit('change', update.state.doc.toString());
        }),
      ],
    }),
  });
  view.focus();
});
onUnmounted(() => view?.destroy());

watch(() => props.wordWrap, () => view?.dispatch({ effects: wrap.reconfigure(wrapping()) }));
watch(() => props.fontSize, () => view?.dispatch({ effects: font.reconfigure(fontTheme()) }));

defineExpose({ find: () => view && openSearchPanel(view) });
</script>

<template><div ref="host" class="code-editor-host" /></template>
