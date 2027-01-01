import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findReferences } from './graph.js';

type Row = Record<string, string | null>;

const row = (fromId: string, toId: string, toType: string, toName: string, namespace: string | null = null): Row => ({
  MetadataComponentId: fromId,
  RefMetadataComponentId: toId,
  RefMetadataComponentType: toType,
  RefMetadataComponentName: toName,
  RefMetadataComponentNamespace: namespace,
});

const TYPES = [
  { xmlName: 'ApexClass' },
  { xmlName: 'Layout' },
  { xmlName: 'LightningComponentBundle' },
  { xmlName: 'CustomObject', childXmlNames: ['CustomField', 'ValidationRule'] },
];

/** `listed` is what `org list metadata` knows: ids by type and full name. Edges are queried by id only. */
function fakeCli(edges: Row[], listed: Record<string, Record<string, string>> = {}) {
  const queries: string[] = [];
  const cli = {
    async execute(args: string[]) {
      const value = (flag: string) => args[args.indexOf(flag) + 1];
      if (args[2] === 'metadata-types') return { metadataObjects: TYPES };
      if (args[2] === 'metadata') {
        const type = value('--metadata-type');
        return Object.entries(listed[type] ?? {}).map(([fullName, id]) => ({ fullName, id, type }));
      }
      const query = value('--query');
      queries.push(query);
      // Salesforce does not allow this object to be filtered by component name.
      if (/MetadataComponentName\s*(IN|=)/.test(query)) throw new Error('field MetadataComponentName can not be filtered');
      const quoted = [...query.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((match) => match[1]);
      return { records: edges.filter((edge) => quoted.includes(edge.MetadataComponentId!)) };
    },
  };
  return { cli, queries };
}

const apex = (...names: string[]) => Object.fromEntries(names.map((name) => [name, `id_${name}`]));

test('follows references of references', async () => {
  const { cli } = fakeCli(
    [
      row('lwc1', 'id_AccountHelper', 'ApexClass', 'AccountHelper'),
      row('id_AccountHelper', 'fld1', 'CustomField', 'Tier'),
      row('id_AccountHelper', 'std1', 'StandardEntity', 'Account'),
    ],
    { LightningComponentBundle: { accountCard: 'lwc1' }, ApexClass: apex('AccountHelper'), CustomField: { 'Account.Tier__c': 'fld1' } },
  );
  const result = await findReferences(cli, 'dev', [{ type: 'LightningComponentBundle', fullName: 'accountCard' }]);
  assert.deepEqual(result.found, [
    { type: 'ApexClass', fullName: 'AccountHelper', neededBy: ['LightningComponentBundle:accountCard'] },
    { type: 'CustomField', fullName: 'Account.Tier__c', neededBy: ['ApexClass:AccountHelper'] },
  ]);
  assert.deepEqual(result.unavailable, []);
  assert.deepEqual(result.unchecked, []);
  assert.equal(result.truncated, false);
});

test('takes full names from the org, so custom metadata types and layouts are named correctly', async () => {
  const { cli } = fakeCli([row('lay1', 'obj1', 'CustomObject', 'Setting'), row('obj1', 'fldC', 'CustomField', 'Rate')], {
    Layout: { 'Account-Account Layout': 'lay1' },
    CustomObject: { Setting__mdt: 'obj1' },
    CustomField: { 'Setting__mdt.Rate__c': 'fldC' },
  });
  const result = await findReferences(cli, 'dev', [{ type: 'Layout', fullName: 'Account-Account Layout' }]);
  assert.deepEqual(result.found.map((item) => item.fullName), ['Setting__mdt', 'Setting__mdt.Rate__c']);
});

test('reports a selected component it cannot look up', async () => {
  const { cli } = fakeCli([]);
  const result = await findReferences(cli, 'dev', [{ type: 'ApexClass', fullName: "Bob's" }]);
  assert.deepEqual(result.unchecked, [{ type: 'ApexClass', fullName: "Bob's" }]);
});

test('ends on a cycle and lists each once', async () => {
  const { cli } = fakeCli([row('id_A', 'id_B', 'ApexClass', 'B'), row('id_B', 'id_A', 'ApexClass', 'A')], { ApexClass: apex('A', 'B') });
  const result = await findReferences(cli, 'dev', [{ type: 'ApexClass', fullName: 'A' }]);
  assert.deepEqual(result.found.map((item) => item.fullName), ['B']);
});

test('reports managed, unknown and unresolvable items instead of listing them', async () => {
  const { cli } = fakeCli(
    [
      row('id_A', 'm', 'ApexClass', 'Billing', 'acme'),
      row('id_A', 'gone', 'CustomField', 'Ghost'),
      // A type the CLI cannot retrieve would make it reject the whole package.
      row('id_A', 'look', 'LookupFilter', 'Filter_1'),
    ],
    { ApexClass: apex('A') },
  );
  const result = await findReferences(cli, 'dev', [{ type: 'ApexClass', fullName: 'A' }]);
  assert.deepEqual(result.found, []);
  assert.deepEqual(result.unavailable, [
    { type: 'ApexClass', name: 'acme__Billing', reason: 'managed package' },
    { type: 'CustomField', name: 'Ghost', reason: 'name not resolved' },
    { type: 'LookupFilter', name: 'Filter_1', reason: 'unsupported type' },
  ]);
});

test('splits a full batch and flags a full single item', async () => {
  const full = Array.from({ length: 2000 }, (_, index) => row('id_A', `c${index}`, 'StandardEntity', 'X'));
  const { cli, queries } = fakeCli(full, { ApexClass: apex('A', 'Quiet') });
  const result = await findReferences(cli, 'dev', [
    { type: 'ApexClass', fullName: 'A' },
    { type: 'ApexClass', fullName: 'Quiet' },
  ]);
  assert.equal(queries.length, 3);
  assert.equal(result.truncated, true);
});
