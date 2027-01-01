import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findReferences } from './graph.js';

type Row = Record<string, string | null>;

const row = (fromId: string, fromType: string, fromName: string, toId: string, toType: string, toName: string, namespace: string | null = null): Row => ({
  MetadataComponentId: fromId,
  MetadataComponentType: fromType,
  MetadataComponentName: fromName,
  RefMetadataComponentId: toId,
  RefMetadataComponentType: toType,
  RefMetadataComponentName: toName,
  RefMetadataComponentNamespace: namespace,
});

/** Answers dependency queries from `edges`, and Tooling name lookups from `objects`. */
function fakeCli(edges: Row[], objects: Record<string, Row[]> = {}) {
  const queries: string[] = [];
  const cli = {
    async execute(args: string[]) {
      const query = args[args.indexOf('--query') + 1];
      queries.push(query);
      const table = /FROM (\w+)/.exec(query)![1];
      const quoted = [...query.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map((match) => match[1].replace(/\\(.)/g, '$1'));
      if (table !== 'MetadataComponentDependency') return { records: (objects[table] ?? []).filter((record) => quoted.includes(record.Id!)) };
      const byId = /MetadataComponentId IN/.test(query);
      return {
        records: edges.filter((edge) =>
          byId ? quoted.includes(edge.MetadataComponentId!) : edge.MetadataComponentType === quoted[0] && quoted.slice(1).includes(edge.MetadataComponentName!),
        ),
      };
    },
  };
  return { cli, queries };
}

test('follows references of references', async () => {
  const { cli } = fakeCli(
    [
      row('lwc1', 'LightningComponentBundle', 'accountCard', 'cls1', 'ApexClass', 'AccountHelper'),
      row('cls1', 'ApexClass', 'AccountHelper', 'fld1', 'CustomField', 'Tier'),
      row('cls1', 'ApexClass', 'AccountHelper', 'std1', 'StandardEntity', 'Account'),
    ],
    { CustomField: [{ Id: 'fld1', DeveloperName: 'Tier', NamespacePrefix: null, TableEnumOrId: 'Account' }] },
  );
  const result = await findReferences(cli, 'dev', [{ type: 'LightningComponentBundle', fullName: 'accountCard' }]);
  assert.deepEqual(result.found, [
    { type: 'ApexClass', fullName: 'AccountHelper', neededBy: ['LightningComponentBundle:accountCard'] },
    { type: 'CustomField', fullName: 'Account.Tier__c', neededBy: ['ApexClass:AccountHelper'] },
  ]);
  assert.deepEqual(result.unavailable, []);
  assert.equal(result.truncated, false);
});

test('names a field on a custom object, and a selected field is matched by object', async () => {
  const { cli } = fakeCli(
    [
      row('fldA', 'CustomField', 'Total', 'cls1', 'ApexClass', 'Money'),
      row('fldB', 'CustomField', 'Total', 'cls2', 'ApexClass', 'Unrelated'),
      row('cls1', 'ApexClass', 'Money', 'fldC', 'CustomField', 'Rate'),
    ],
    {
      CustomField: [
        { Id: 'fldA', DeveloperName: 'Total', NamespacePrefix: null, TableEnumOrId: '01Iobj1' },
        { Id: 'fldB', DeveloperName: 'Total', NamespacePrefix: null, TableEnumOrId: 'Account' },
        { Id: 'fldC', DeveloperName: 'Rate', NamespacePrefix: null, TableEnumOrId: '01Iobj1' },
      ],
      CustomObject: [{ Id: '01Iobj1', DeveloperName: 'Invoice', NamespacePrefix: null }],
    },
  );
  const result = await findReferences(cli, 'dev', [{ type: 'CustomField', fullName: 'Invoice__c.Total__c' }]);
  assert.deepEqual(result.found.map((item) => item.fullName), ['Money', 'Invoice__c.Rate__c']);
});

test('ends on a cycle and lists each once', async () => {
  const { cli } = fakeCli([row('a', 'ApexClass', 'A', 'b', 'ApexClass', 'B'), row('b', 'ApexClass', 'B', 'a', 'ApexClass', 'A')]);
  const result = await findReferences(cli, 'dev', [{ type: 'ApexClass', fullName: 'A' }]);
  assert.deepEqual(result.found.map((item) => item.fullName), ['B']);
});

test('escapes quotes and backslashes', async () => {
  const { cli, queries } = fakeCli([]);
  await findReferences(cli, 'dev', [{ type: 'Layout', fullName: "Bob's\\Layout" }]);
  assert.ok(queries[0].includes("'Bob\\'s\\\\Layout'"), queries[0]);
});

test('reports managed and unresolvable items instead of listing them', async () => {
  const { cli } = fakeCli([
    row('a', 'ApexClass', 'A', 'm', 'ApexClass', 'Billing', 'acme'),
    row('a', 'ApexClass', 'A', 'gone', 'CustomField', 'Ghost'),
  ]);
  const result = await findReferences(cli, 'dev', [{ type: 'ApexClass', fullName: 'A' }]);
  assert.deepEqual(result.found, []);
  assert.deepEqual(result.unavailable, [
    { type: 'ApexClass', name: 'acme__Billing', reason: 'managed package' },
    { type: 'CustomField', name: 'Ghost', reason: 'name not resolved' },
  ]);
});

test('splits a full batch and flags a full single item', async () => {
  const full = Array.from({ length: 2000 }, (_, index) => row('a', 'ApexClass', 'A', `c${index}`, 'StandardEntity', 'X'));
  const { cli, queries } = fakeCli(full);
  const result = await findReferences(cli, 'dev', [
    { type: 'ApexClass', fullName: 'A' },
    { type: 'ApexClass', fullName: 'Quiet' },
  ]);
  assert.equal(queries.length, 3);
  assert.equal(result.truncated, true);
});
