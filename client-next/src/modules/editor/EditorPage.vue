<script setup lang="ts">
import { FilePlus2, FileX2, Maximize2, Minimize2, Save, Search, WrapText, X, ZoomIn, ZoomOut } from '@lucide/vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import { computed, reactive, ref, shallowRef, watch } from 'vue';
import { useRouter } from 'vue-router';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import EmptyState from '@/components/EmptyState.vue';
import LoadingState from '@/components/LoadingState.vue';
import SearchInput from '@/components/SearchInput.vue';
import { useDebounced } from '@/composables/useDebounced';
import { useNotify } from '@/composables/useNotify';
import { invalidate, orgKey } from '@/composables/useResource';
import { useStored } from '@/composables/useStored';
import { api, errorMessage, orgPath } from '@/lib/api';
import { useOrgStore } from '@/stores/org';
import CodeEditor from './CodeEditor.vue';
import FileChip from './FileChip.vue';
import { languageForFile } from './language';
import { deployFailed, deployFailureMessages, type LogEntry } from './logs';
import LogsPanel from './LogsPanel.vue';
import NewComponentModal from './NewComponentModal.vue';
import TypeSection from './TypeSection.vue';
import { componentKey, EDITOR_TYPE_DEFS, fileLabel, tabKey, type ComponentFiles, type EditorTab } from './types';

const API_VERSION = '65.0';

interface Opened extends ComponentFiles {
  type: string;
  fullName: string;
}
interface Target {
  org: string;
  type: string;
  fullName: string;
}

const store = useOrgStore();
const notify = useNotify();
const router = useRouter();

const search = ref('');
const query = useDebounced(search);
const openSections = reactive<Record<string, boolean>>({});
const expanded = reactive(new Set<string>());
const componentFiles = reactive<Record<string, ComponentFiles>>({});
const busyComponent = ref<string | null>(null);

const tabs = ref<EditorTab[]>([]);
const activeTabKey = ref<string | null>(null);
const activeTab = computed(() => tabs.value.find((tab) => tab.key === activeTabKey.value));

const creating = ref(false);
const newOpen = ref(false);
const renaming = shallowRef<Target>();
const newName = ref('');
const deleting = shallowRef<Target>();
const changing = ref(false);

const wordWrap = useStored('sf-editor-wrap', false);
const zen = useStored('sf-editor-zen', false);
const fontSize = useStored('sf-editor-font-size', 13);
const logsHidden = useStored('sf-editor-logs-hidden', false);
const logs = ref<LogEntry[]>([]);
const editor = ref<InstanceType<typeof CodeEditor>>();

// A confirmation opened against one org must not be carried out against another.
watch(
  () => store.orgId,
  () => {
    renaming.value = undefined;
    deleting.value = undefined;
  },
);

function log(kind: LogEntry['kind'], component: string, category: string, message: string) {
  const entry = { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, timestamp: Date.now(), kind, component, category, message };
  logs.value = [...logs.value.slice(-199), entry];
}

function logFailure(component: string, category: string, error: unknown) {
  log('ERROR', component, category, errorMessage(error));
  notify.error(error);
}

function logDeploy(result: any, component: string, category: string, success: string) {
  if (!deployFailed(result)) {
    log('SUCCESS', component, category, success);
    return true;
  }
  const messages = deployFailureMessages(result);
  for (const message of messages.length ? messages : ['The org rejected the deployment.']) log('ERROR', component, category, message);
  return false;
}

const refreshList = (org: string, type: string) => invalidate(orgKey(org, 'metadata', type));
const tabOf = (key: string) => tabs.value.find((tab) => tab.key === key);

function remember(org: string, response: Opened) {
  componentFiles[componentKey(org, response.type, response.fullName)] = { files: response.files, mainFile: response.mainFile };
}

function forget({ org, type, fullName }: Target) {
  tabs.value = tabs.value.filter((tab) => !(tab.org === org && tab.type === type && tab.fullName === fullName));
  if (!activeTab.value) activeTabKey.value = tabs.value.at(-1)?.key ?? null;
  delete componentFiles[componentKey(org, type, fullName)];
  expanded.delete(componentKey(org, type, fullName));
}

async function openComponent(type: string, fullName: string, force = false) {
  const org = store.orgId;
  busyComponent.value = componentKey(org, type, fullName);
  log('FETCH', fullName, type, 'Fetch process started. Please wait…');
  try {
    const response = await api<Opened>(`${orgPath(org)}/editor/open`, { method: 'POST', body: JSON.stringify({ type, fullName, force }) });
    remember(org, response);
    log('SUCCESS', fullName, type, 'Fetched successfully.');
  } catch (error) {
    logFailure(fullName, type, error);
  } finally {
    busyComponent.value = null;
  }
}

async function openFile(type: string, fullName: string, file: string) {
  const org = store.orgId;
  const key = tabKey(org, type, fullName, file);
  activeTabKey.value = key;
  if (tabOf(key)) return;
  tabs.value.push({ key, org, type, fullName, file, content: '', original: '', loading: true, saving: false });
  try {
    const params = new URLSearchParams({ type, fullName, file });
    const response = await api<{ content: string }>(`${orgPath(org)}/editor/file?${params}`);
    const tab = tabOf(key);
    if (tab) Object.assign(tab, { content: response.content, original: response.content, loading: false });
  } catch (error) {
    notify.error(error);
    closeTab(key);
  }
}

function toggleComponent(type: string, fullName: string) {
  const key = componentKey(store.orgId, type, fullName);
  if (expanded.has(key)) return void expanded.delete(key);
  expanded.add(key);
  if (!componentFiles[key]) void openComponent(type, fullName);
}

function closeTab(key: string) {
  tabs.value = tabs.value.filter((tab) => tab.key !== key);
  if (activeTabKey.value === key) activeTabKey.value = tabs.value.at(-1)?.key ?? null;
}

function edit(content: string) {
  if (activeTab.value) activeTab.value.content = content;
}

async function saveTab() {
  const tab = activeTab.value;
  if (!tab || tab.saving || tab.loading) return;
  const { org, type, fullName, file, content } = tab;
  tab.saving = true;
  log('FETCH', fullName, type, `Deploying ${fileLabel(file)}. Please wait…`);
  try {
    const result = await api(`${orgPath(org)}/editor/file`, { method: 'PUT', body: JSON.stringify({ type, fullName, file, content }) });
    // What was sent, not what is in the editor now: typing during a deploy stays unsaved.
    tab.original = content;
    if (logDeploy(result, fullName, type, `${fileLabel(file)} deployed successfully.`)) notify.success('Deployed', `${fileLabel(file)} saved to ${org}`);
    else notify.error('Deploy failed', `${fullName} was saved locally but the org rejected the deployment.`);
  } catch (error) {
    logFailure(fullName, type, error);
  } finally {
    tab.saving = false;
  }
}

async function createComponent(type: string, fullName: string, sobject?: string) {
  if (creating.value) return;
  const org = store.orgId;
  creating.value = true;
  log('FETCH', fullName, type, 'Create process started. Please wait…');
  try {
    const response = await api<Opened & { deploy: any }>(`${orgPath(org)}/editor/create`, {
      method: 'POST',
      body: JSON.stringify({ type, fullName, sobject }),
    });
    refreshList(org, type);
    openSections[type] = true;
    remember(org, response);
    expanded.add(componentKey(org, type, fullName));
    newOpen.value = false;
    if (response.mainFile && org === store.orgId) await openFile(type, fullName, response.mainFile);
    if (logDeploy(response.deploy, fullName, type, 'Created and deployed successfully.')) notify.success('Component created', `${fullName} deployed to ${org}`);
    else notify.error('Created locally, but deploy failed', `${fullName} was not created in ${org}. See Logs.`);
  } catch (error) {
    logFailure(fullName, type, error);
  } finally {
    creating.value = false;
  }
}

function askRename(type: string, fullName: string) {
  newName.value = '';
  renaming.value = { org: store.orgId, type, fullName };
}

async function renameComponent(confirmation: string) {
  const target = renaming.value;
  if (!target || changing.value) return;
  const { org, type, fullName } = target;
  changing.value = true;
  log('FETCH', fullName, type, `Renaming to ${newName.value}. Please wait…`);
  try {
    const response = await api<Opened & { created: any; deleted: any }>(`${orgPath(org)}/editor/rename`, {
      method: 'POST',
      body: JSON.stringify({ type, fullName, newFullName: newName.value, confirmation }),
    });
    refreshList(org, type);
    forget(target);
    remember(org, response);
    expanded.add(componentKey(org, response.type, response.fullName));
    renaming.value = undefined;
    logDeploy(response.created, response.fullName, response.type, `Renamed from ${fullName}.`);
    if (response.deleted?.error) log('ERROR', fullName, type, `Old component was not removed: ${response.deleted.error}`);
    else logDeploy(response.deleted, fullName, type, 'Old component deleted.');
    notify.success('Renamed', `${fullName} → ${response.fullName}. The old component was deleted from ${org}.`);
  } catch (error) {
    logFailure(fullName, type, error);
  } finally {
    changing.value = false;
  }
}

async function deleteComponent(confirmation: string) {
  const target = deleting.value;
  if (!target || changing.value) return;
  const { org, type, fullName } = target;
  changing.value = true;
  log('FETCH', fullName, type, 'Delete process started. Please wait…');
  try {
    const result = await api(`${orgPath(org)}/editor/delete`, { method: 'POST', body: JSON.stringify({ type, fullName, confirmation }) });
    refreshList(org, type);
    forget(target);
    deleting.value = undefined;
    if (logDeploy(result, fullName, type, 'Deleted successfully.')) notify.success('Deleted', `${fullName} was removed from ${org}`);
    else notify.error('Delete failed', `${fullName} may not have been removed from ${org}. See Logs.`);
  } catch (error) {
    logFailure(fullName, type, error);
  } finally {
    changing.value = false;
  }
}

async function backup(type: string, fullName: string) {
  const org = store.orgId;
  log('FETCH', fullName, type, 'Backup started. Please wait…');
  try {
    await api('/retrievals', {
      method: 'POST',
      body: JSON.stringify({ org, orgLabel: org, selections: [{ type, members: [fullName] }], apiVersion: API_VERSION, downloadName: `${fullName}.zip` }),
    });
    invalidate('jobs:retrievals');
    log('SUCCESS', fullName, type, 'Backup queued — see Retrieval history.');
    notify.success('Backup started', `${fullName} is being retrieved as a ZIP`, { label: 'Track it', run: () => void router.push('/history') });
  } catch (error) {
    logFailure(fullName, type, error);
  }
}

async function addFile(type: string, fullName: string, kind: string) {
  const org = store.orgId;
  busyComponent.value = componentKey(org, type, fullName);
  log('FETCH', fullName, type, `Adding ${kind.toLowerCase()} file. Please wait…`);
  try {
    const response = await api<ComponentFiles & { deploy: any }>(`${orgPath(org)}/editor/files`, {
      method: 'POST',
      body: JSON.stringify({ type, fullName, kind }),
    });
    remember(org, { ...response, type, fullName });
    logDeploy(response.deploy, fullName, type, `${kind.toLowerCase()} file added and deployed.`);
  } catch (error) {
    logFailure(fullName, type, error);
  } finally {
    busyComponent.value = null;
  }
}
</script>

<template>
  <div class="code-editor-page" :class="{ 'is-zen': zen }">
    <aside v-if="!zen" class="code-editor-sidebar" aria-label="Components">
      <Button severity="secondary" @click="newOpen = true"><FilePlus2 :size="15" aria-hidden="true" /> New Item</Button>
      <SearchInput v-model="search" placeholder="Search components…" />
      <div class="min-h-0 flex-1 overflow-y-auto">
        <TypeSection
          v-for="def in EDITOR_TYPE_DEFS"
          :key="def.type"
          :def="def"
          :org-id="store.orgId"
          :query="query"
          :open="!!openSections[def.type]"
          :expanded="expanded"
          :component-files="componentFiles"
          :busy-component="busyComponent"
          :active-tab-key="activeTabKey"
          @toggle="openSections[def.type] = !openSections[def.type]"
          @component="(name) => toggleComponent(def.type, name)"
          @file="(name, file) => openFile(def.type, name, file)"
          @refresh="(name) => openComponent(def.type, name, true)"
          @backup="(name) => backup(def.type, name)"
          @rename="(name) => askRename(def.type, name)"
          @remove="(name) => (deleting = { org: store.orgId, type: def.type, fullName: name })"
          @add="(name, kind) => addFile(def.type, name, kind)"
        />
      </div>
    </aside>

    <section class="code-editor-main">
      <div class="code-editor-tabbar">
        <div v-for="tab in tabs" :key="tab.key" class="code-editor-tab" :class="{ 'is-active': activeTabKey === tab.key }">
          <button type="button" class="flex cursor-pointer items-center gap-1.5" @click="activeTabKey = tab.key">
            <FileChip :file="tab.file" />
            <span v-if="tab.content !== tab.original" class="dirty-dot" title="Unsaved changes" />
            <span class="mono">{{ fileLabel(tab.file) }}</span>
            <span v-if="tab.org !== store.orgId" class="badge">{{ tab.org }}</span>
          </button>
          <button type="button" class="cursor-pointer" :aria-label="`Close ${tab.file}`" @click="closeTab(tab.key)"><X :size="12" /></button>
        </div>
      </div>

      <div v-if="activeTab" class="code-editor-toolbar">
        <span class="mono hint min-w-0 truncate">{{ activeTab.type }} / {{ activeTab.fullName }} / {{ fileLabel(activeTab.file) }}</span>
        <span v-if="activeTab.org !== store.orgId" class="badge badge-warning">Opened from {{ activeTab.org }}</span>
        <span class="ml-auto flex items-center gap-1">
          <Button severity="secondary" text title="Find" aria-label="Find" @click="editor?.find()"><Search :size="15" /></Button>
          <Button severity="secondary" :text="!wordWrap" title="Toggle word wrap" aria-label="Toggle word wrap" :aria-pressed="wordWrap" @click="wordWrap = !wordWrap"><WrapText :size="15" /></Button>
          <Button severity="secondary" text title="Zoom out" aria-label="Zoom out" @click="fontSize = Math.max(10, fontSize - 1)"><ZoomOut :size="15" /></Button>
          <Button severity="secondary" text title="Zoom in" aria-label="Zoom in" @click="fontSize = Math.min(24, fontSize + 1)"><ZoomIn :size="15" /></Button>
          <Button severity="secondary" text :title="zen ? 'Exit zen mode' : 'Zen mode'" :aria-label="zen ? 'Exit zen mode' : 'Zen mode'" @click="zen = !zen">
            <component :is="zen ? Minimize2 : Maximize2" :size="15" />
          </Button>
          <Button :loading="activeTab.saving" :disabled="activeTab.saving || activeTab.content === activeTab.original" @click="saveTab">
            <Save :size="15" aria-hidden="true" /> Save &amp; deploy
          </Button>
        </span>
      </div>

      <div class="code-editor-body">
        <EmptyState v-if="!activeTab" :icon="FileX2" title="No file open" text="Pick a component from the sidebar, or create a new one." />
        <LoadingState v-else-if="activeTab.loading" label="Loading file…" />
        <CodeEditor
          v-else
          :key="activeTab.key"
          ref="editor"
          :value="activeTab.content"
          :language="languageForFile(activeTab.file)"
          :word-wrap="wordWrap"
          :font-size="fontSize"
          @change="edit"
          @save="saveTab"
        />
      </div>

      <LogsPanel :logs="logs" :hidden="logsHidden" @clear="logs = []" @close="logsHidden = true" @show="logsHidden = false" />
    </section>
  </div>

  <NewComponentModal
    v-if="newOpen"
    :initial-type="activeTab?.type ?? EDITOR_TYPE_DEFS[0].type"
    :busy="creating"
    @close="newOpen = false"
    @create="createComponent"
  />

  <ConfirmDialog
    v-if="renaming"
    :title="`Rename ${renaming.fullName}`"
    :phrase="`RENAME ${renaming.fullName}`"
    :description="`Salesforce has no true rename for this metadata type. This deploys the new name as a new component, then deletes ${renaming.fullName} from ${renaming.org}. Anything referencing the old name elsewhere in the org will break.`"
    confirm-label="Rename"
    :busy="changing"
    :incomplete="!newName.trim() || newName === renaming.fullName"
    @confirm="renameComponent"
    @close="renaming = undefined"
  >
    <div class="field">
      <label for="rename-name">New name</label>
      <InputText id="rename-name" v-model="newName" class="mono" spellcheck="false" :disabled="changing" />
    </div>
  </ConfirmDialog>

  <ConfirmDialog
    v-if="deleting"
    :title="`Delete ${deleting.fullName}`"
    :phrase="`DELETE ${deleting.fullName}`"
    :description="`This permanently deletes ${deleting.fullName} from ${deleting.org} via a destructive-changes deployment. Consider a backup first.`"
    confirm-label="Delete"
    :busy="changing"
    @confirm="deleteComponent"
    @close="deleting = undefined"
  />
</template>
