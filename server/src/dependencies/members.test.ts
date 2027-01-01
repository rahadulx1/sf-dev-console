import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { memberContent } from './members.js';

const dirs: string[] = [];
const typeDirMap = { classes: 'ApexClass', lwc: 'LightningComponentBundle', objects: 'CustomObject' };

async function retrieval(files: Record<string, string>) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'sf-members-'));
  dirs.push(root);
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), content);
  }
  return root;
}

const object = (fields: string) => `<?xml version="1.0"?>\n<CustomObject>\n${fields}\n</CustomObject>`;
const field = (name: string, type: string) => `<fields><fullName>${name}</fullName><type>${type}</type></fields>`;

test.after(() => Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true }))));

test('finds a field inside its object file', async () => {
  const root = await retrieval({ 'unpackaged/objects/Account.object': object(field('Other__c', 'Text') + field('Tier__c', 'Picklist')) });
  const content = await memberContent(root, { type: 'CustomField', fullName: 'Account.Tier__c' }, typeDirMap);
  assert.ok(content?.includes('Picklist') && !content.includes('Other__c'));
});

test('a field absent from an existing object is undefined', async () => {
  const root = await retrieval({ 'unpackaged/objects/Account.object': object(field('Other__c', 'Text')) });
  assert.equal(await memberContent(root, { type: 'CustomField', fullName: 'Account.Tier__c' }, typeDirMap), undefined);
});

test('finds a custom label', async () => {
  const root = await retrieval({
    'unpackaged/labels/CustomLabels.labels': '<CustomLabels><labels><fullName>Greeting</fullName><value>Hi</value></labels></CustomLabels>',
  });
  assert.ok((await memberContent(root, { type: 'CustomLabel', fullName: 'Greeting' }, typeDirMap))?.includes('Hi'));
});

test('reads a whole bundle', async () => {
  const files = (html: string) => ({ 'unpackaged/lwc/card/card.js': 'export default 1;', 'unpackaged/lwc/card/card.html': html });
  const ref = { type: 'LightningComponentBundle', fullName: 'card' };
  const one = await memberContent(await retrieval(files('<template>a</template>')), ref, typeDirMap);
  const two = await memberContent(await retrieval(files('<template>b</template>')), ref, typeDirMap);
  assert.ok(one && two);
  assert.notEqual(one, two);
});

test('ignores formatting differences', async () => {
  const ref = { type: 'CustomField', fullName: 'Account.Tier__c' };
  const tight = await retrieval({ 'unpackaged/objects/Account.object': object(field('Tier__c', 'Text')) });
  const loose = await retrieval({
    'unpackaged/unpackaged/objects/Account.object': object('<fields>\n  <type>Text</type>\n  <fullName>Tier__c</fullName>\n</fields>'),
  });
  assert.equal(await memberContent(tight, ref, typeDirMap), await memberContent(loose, ref, typeDirMap));
});
