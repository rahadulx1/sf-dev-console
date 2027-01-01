import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { normalizeMetadataContent } from '../metadataNormalizer.js';
import { groupMetadataFiles, stripUnpackagedWrapper } from '../orgDeployCompare.js';
import type { Selection } from '../types.js';
import type { MemberRef } from './graph.js';

interface Contained {
  /** The element each member is, inside the file that holds it. */
  tag: string;
  file: (fullName: string) => string;
  name: (fullName: string) => string;
}

const inObject = (tag: string): Contained => ({
  tag,
  file: (fullName) => `objects/${fullName.split('.')[0]}.object`,
  name: (fullName) => fullName.slice(fullName.indexOf('.') + 1),
});

/** Types that Metadata API format keeps inside another component's file. */
export const CONTAINED: Record<string, Contained> = {
  CustomField: inObject('fields'),
  ValidationRule: inObject('validationRules'),
  RecordType: inObject('recordTypes'),
  ListView: inObject('listViews'),
  WebLink: inObject('webLinks'),
  CompactLayout: inObject('compactLayouts'),
  FieldSet: inObject('fieldSets'),
  BusinessProcess: inObject('businessProcesses'),
  CustomLabel: { tag: 'labels', file: () => 'labels/CustomLabels.labels', name: (fullName) => fullName },
};

async function listFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
}

/** Normalized content of one member in a retrieved metadata-format folder, or undefined if absent. */
export async function memberContent(root: string, ref: MemberRef, typeDirMap: Record<string, string>): Promise<string | undefined> {
  const files = await listFiles(root);
  const contained = CONTAINED[ref.type];
  if (contained) {
    const wanted = contained.file(ref.fullName);
    const file = files.find((candidate) => stripUnpackagedWrapper(candidate.split('/')).join('/') === wanted);
    if (!file) return undefined;
    const xml = await readFile(path.join(root, file), 'utf8');
    const name = contained.name(ref.fullName);
    for (const [block] of xml.matchAll(new RegExp(`<${contained.tag}>[\\s\\S]*?</${contained.tag}>`, 'g'))) {
      if (/<fullName>([^<]*)<\/fullName>/.exec(block)?.[1] === name) return String(normalizeMetadataContent('member.xml', Buffer.from(block)));
    }
    return undefined;
  }

  const group = groupMetadataFiles(files, typeDirMap).find((candidate) => candidate.type === ref.type && candidate.fullName === ref.fullName);
  if (!group) return undefined;
  let content = '';
  for (const file of [...group.files].sort()) {
    const name = stripUnpackagedWrapper(file.split('/')).join('/');
    content += `${name}\n${String(normalizeMetadataContent(file, await readFile(path.join(root, file))))}\n`;
  }
  return content;
}

/**
 * The components a ticked row stands for. A row that is only the file around some selected
 * members (an object holding selected fields) stands for those members, not for the whole of it.
 */
export function rowMembers(row: MemberRef & { files: string[] }, selections: Selection[]): MemberRef[] {
  const asked = (type: string, name: string) => selections.some((s) => s.type === type && (s.members.includes(name) || s.members.includes('*')));
  if (asked(row.type, row.fullName)) return [{ type: row.type, fullName: row.fullName }];
  const files = new Set(row.files.map((file) => stripUnpackagedWrapper(file.split('/')).join('/')));
  const members = selections.flatMap(({ type, members }) => {
    const contained = CONTAINED[type];
    // A wildcard names no members, so the file can only be deployed as itself.
    if (!contained || members.includes('*')) return [];
    return members.filter((fullName) => files.has(contained.file(fullName))).map((fullName) => ({ type, fullName }));
  });
  return members.length ? members : [{ type: row.type, fullName: row.fullName }];
}
