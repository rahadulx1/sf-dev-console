import { Braces, Component as Bundle, FileCode, FileCode2, LayoutTemplate, Zap } from '@lucide/vue';
import type { Component } from 'vue';

export interface EditorTypeDef {
  type: string;
  label: string;
  bundle: boolean;
  icon: Component;
}

export const EDITOR_TYPE_DEFS: EditorTypeDef[] = [
  { type: 'ApexClass', label: 'Apex Classes', bundle: false, icon: Braces },
  { type: 'ApexTrigger', label: 'Apex Triggers', bundle: false, icon: Zap },
  { type: 'LightningComponentBundle', label: 'Lightning Web Components', bundle: true, icon: Bundle },
  { type: 'AuraDefinitionBundle', label: 'Aura Components', bundle: true, icon: LayoutTemplate },
  { type: 'ApexPage', label: 'Visualforce Pages', bundle: false, icon: FileCode },
  { type: 'ApexComponent', label: 'Visualforce Components', bundle: false, icon: FileCode2 },
];

export interface EditorTab {
  key: string;
  /** The org the source was retrieved from, and the only one it is saved back to. */
  org: string;
  type: string;
  fullName: string;
  file: string;
  content: string;
  original: string;
  loading: boolean;
  saving: boolean;
}

export interface ComponentFiles {
  files: string[];
  mainFile?: string;
}

export const componentKey = (org: string, type: string, fullName: string) => `${org}:${type}:${fullName}`;
export const tabKey = (org: string, type: string, fullName: string, file: string) => `${componentKey(org, type, fullName)}:${file}`;
export const fileLabel = (file: string) => file.split('/').at(-1)!;
