import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';

const home = await mkdtemp(path.join(tmpdir(), 'sf-console-dependencies-'));
process.env.SF_CONSOLE_HOME = home;
const { initStorage } = await import('../state/store.js');
await initStorage();
const { orgDeployRoutes } = await import('./orgDeploy.js');

const cls = (name: string, body: string) => ({ [`classes/${name}.cls`]: `public class ${name} { ${body} }` });

/** What each org would hand back for a retrieval. */
const ORGS: Record<string, Record<string, string>> = {
  source: {
    'lwc/card/card.js': "import run from '@salesforce/apex/Scanned.run';",
    ...cls('Missing', 'a'),
    ...cls('Changed', 'new'),
    ...cls('Same', 's'),
    ...cls('Scanned', 'x'),
  },
  target: { ...cls('Changed', 'old'), ...cls('Same', 's') },
};

const edge = (from: string, to: string, type = 'ApexClass') => ({
  MetadataComponentId: `id_${from}`,
  RefMetadataComponentId: `id_${to}`,
  RefMetadataComponentType: type,
  RefMetadataComponentName: to,
  RefMetadataComponentNamespace: null,
});

interface Scenario {
  query?: boolean;
  /** The destination retrieval after Compare throws, or finishes `Failed` without throwing. */
  targetAfterCompare?: 'throws' | 'fails';
  /** Files the source org has on top of the usual ones. */
  files?: Record<string, string>;
  listed?: Record<string, string[]>;
  edges?: ReturnType<typeof edge>[];
}

const LISTED: Record<string, string[]> = { LightningComponentBundle: ['card'], ApexClass: ['Missing', 'Changed', 'Same', 'Scanned'] };

function fakeCli(scenario: Scenario = {}) {
  let targetRetrievals = 0;
  const listed = { ...LISTED, ...scenario.listed };
  return {
    async execute(args: string[]) {
      const value = (flag: string) => args[args.indexOf(flag) + 1];
      if (args[2] === 'metadata-types') {
        return {
          metadataObjects: [
            { xmlName: 'ApexClass', directoryName: 'classes' },
            { xmlName: 'LightningComponentBundle', directoryName: 'lwc' },
            { xmlName: 'CustomObject', directoryName: 'objects', childXmlNames: ['CustomField', 'ValidationRule'] },
            { xmlName: 'GlobalValueSet', directoryName: 'globalValueSets' },
          ],
        };
      }
      if (args[2] === 'metadata') return (listed[value('--metadata-type')] ?? []).map((fullName) => ({ fullName, id: `id_${fullName}` }));
      if (args[1] === 'query') {
        if (scenario.query) throw new Error('sObject type MetadataComponentDependency is not supported');
        const edges = scenario.edges ?? [edge('card', 'Missing'), edge('card', 'Changed'), edge('card', 'Same')];
        return { records: edges.filter((item) => value('--query').includes(`'${item.MetadataComponentId}'`)) };
      }
      if (args[1] === 'retrieve') {
        const org = value('--target-org');
        if (org === 'target' && ++targetRetrievals > 1 && scenario.targetAfterCompare) {
          if (scenario.targetAfterCompare === 'throws') throw new Error('session expired');
          return { status: 'Failed', success: false, errorMessage: 'LIMIT_EXCEEDED' };
        }
        const files = org === 'source' ? { ...ORGS.source, ...scenario.files } : ORGS.target;
        for (const [file, content] of Object.entries(files)) {
          const to = path.join(value('--target-metadata-dir'), 'unpackaged', file);
          await mkdir(path.dirname(to), { recursive: true });
          await writeFile(to, content);
        }
        return { status: 'Succeeded', success: true };
      }
      return {};
    },
  };
}

async function check(
  scenario: Scenario = {},
  selections = [{ type: 'LightningComponentBundle', members: ['card'] }],
  keys = ['lwc/card'],
) {
  const app = Fastify();
  app.setErrorHandler((error: Error, _req, reply) => reply.status(400).send({ error: error.message }));
  await app.register(orgDeployRoutes, { cliOverride: fakeCli(scenario) });
  const compare = await app.inject({
    method: 'POST',
    url: '/api/org-deploy/compare',
    payload: { sourceOrg: 'source', targetOrg: 'target', selections },
  });
  const { id } = compare.json();
  const response = await app.inject({ method: 'POST', url: `/api/org-deploy/${id}/dependencies`, payload: { keys } });
  return response.json();
}

test.after(() => rm(home, { recursive: true, force: true }));

test('lists missing and different, drops identical', async () => {
  const body = await check();
  assert.equal(body.checked, true);
  assert.deepEqual(
    body.dependencies.map((item: any) => [item.fullName, item.status, item.neededBy]),
    [
      ['Changed', 'different', ['LightningComponentBundle:card']],
      ['Missing', 'missing', ['LightningComponentBundle:card']],
      ['Scanned', 'missing', ['LightningComponentBundle:card']],
    ],
  );
});

test('says the check did not run and keeps scanned classes when the query fails', async () => {
  const body = await check({ query: true });
  assert.equal(body.checked, false);
  assert.match(body.problem, /did not run.*MetadataComponentDependency/);
  assert.deepEqual(body.dependencies.map((item: any) => item.fullName), ['Scanned']);
});

test('claims nothing when the destination cannot be read', async () => {
  const body = await check({ targetAfterCompare: 'throws' });
  assert.equal(body.checked, false);
  assert.match(body.problem, /Could not read target/);
  assert.deepEqual(body.dependencies, []);
});

test('rejects an unknown comparison', async () => {
  const app = Fastify();
  app.setErrorHandler((error: Error, _req, reply) => reply.status(400).send({ error: error.message }));
  await app.register(orgDeployRoutes, { cliOverride: fakeCli() });
  const response = await app.inject({ method: 'POST', url: '/api/org-deploy/00000000-0000-4000-8000-000000000000/dependencies', payload: { keys: [] } });
  assert.equal(response.statusCode, 400);
  assert.match(response.json().error, /expired/);
});

test('claims nothing when the destination retrieval finishes as failed', async () => {
  const body = await check({ targetAfterCompare: 'fails' });
  assert.equal(body.checked, false);
  assert.match(body.problem, /Could not read target.*LIMIT_EXCEEDED/);
  assert.deepEqual(body.dependencies, []);
});

const field = (name: string, extra = '') => `<fields><fullName>${name}</fullName>${extra}</fields>`;
const object = (...fields: string[]) => `<CustomObject>${fields.join('')}</CustomObject>`;
const invoice = { CustomObject: ['Invoice__c'], CustomField: ['Invoice__c.Total__c'] };

test('does not list a field of an object that is being deployed whole', async () => {
  const body = await check(
    {
      files: { ...cls('Svc', ''), 'objects/Invoice__c.object': object(field('Total__c')) },
      listed: { ...invoice, ApexClass: ['Svc'] },
      edges: [edge('Svc', 'Invoice__c', 'CustomObject'), edge('Svc', 'Invoice__c.Total__c', 'CustomField')],
    },
    [{ type: 'ApexClass', members: ['Svc'] }, { type: 'CustomObject', members: ['Invoice__c'] }],
    ['classes/Svc', 'objects/Invoice__c.object'],
  );
  assert.equal(body.checked, true);
  assert.deepEqual(body.dependencies, []);
});

test('checks the fields of a selected object, including lookup targets and value sets', async () => {
  const body = await check(
    {
      files: {
        'objects/Invoice__c.object': object(
          field('Total__c'),
          field('Vendor__c', '<referenceTo>Vendor__c</referenceTo>'),
          field('Tier__c', '<valueSet><valueSetName>Tiers</valueSetName></valueSet>'),
        ),
        'objects/Vendor__c.object': object(),
        'globalValueSets/Tiers.globalValueSet': '<GlobalValueSet/>',
        ...cls('Formula', ''),
      },
      listed: { ...invoice, CustomField: ['Invoice__c.Total__c'] },
      edges: [edge('Invoice__c.Total__c', 'Formula')],
    },
    [{ type: 'CustomObject', members: ['Invoice__c'] }],
    ['objects/Invoice__c.object'],
  );
  assert.deepEqual(
    body.dependencies.map((item: any) => `${item.type} ${item.fullName}`),
    ['ApexClass Formula', 'CustomObject Vendor__c', 'GlobalValueSet Tiers'],
  );
});

test('says which selected components it could not look up', async () => {
  const body = await check({ listed: { LightningComponentBundle: [] } });
  assert.equal(body.checked, false);
  assert.match(body.problem, /card/);
});
