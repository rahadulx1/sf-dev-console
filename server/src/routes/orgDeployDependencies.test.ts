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

const edge = (name: string) => ({
  MetadataComponentId: 'lwc1',
  MetadataComponentType: 'LightningComponentBundle',
  MetadataComponentName: 'card',
  RefMetadataComponentId: `id-${name}`,
  RefMetadataComponentType: 'ApexClass',
  RefMetadataComponentName: name,
  RefMetadataComponentNamespace: null,
});

function fakeCli(failing: { query?: boolean; targetAfterCompare?: boolean } = {}) {
  let targetRetrievals = 0;
  return {
    async execute(args: string[]) {
      const value = (flag: string) => args[args.indexOf(flag) + 1];
      if (args.includes('metadata-types')) {
        return { metadataObjects: [{ xmlName: 'ApexClass', directoryName: 'classes' }, { xmlName: 'LightningComponentBundle', directoryName: 'lwc' }] };
      }
      if (args[1] === 'query') {
        if (failing.query) throw new Error('sObject type MetadataComponentDependency is not supported');
        return { records: /MetadataComponentName IN/.test(value('--query')) ? [edge('Missing'), edge('Changed'), edge('Same')] : [] };
      }
      if (args[1] === 'retrieve') {
        const org = value('--target-org');
        if (org === 'target' && ++targetRetrievals > 1 && failing.targetAfterCompare) throw new Error('session expired');
        const files = ORGS[org];
        for (const [file, content] of Object.entries(files)) {
          const to = path.join(value('--target-metadata-dir'), 'unpackaged', file);
          await mkdir(path.dirname(to), { recursive: true });
          await writeFile(to, content);
        }
        return {};
      }
      return {};
    },
  };
}

async function check(failing: Parameters<typeof fakeCli>[0] = {}) {
  const app = Fastify();
  app.setErrorHandler((error: Error, _req, reply) => reply.status(400).send({ error: error.message }));
  await app.register(orgDeployRoutes, { cliOverride: fakeCli(failing) });
  const compare = await app.inject({
    method: 'POST',
    url: '/api/org-deploy/compare',
    payload: { sourceOrg: 'source', targetOrg: 'target', selections: [{ type: 'LightningComponentBundle', members: ['card'] }] },
  });
  const { id } = compare.json();
  const response = await app.inject({ method: 'POST', url: `/api/org-deploy/${id}/dependencies`, payload: { keys: ['lwc/card'] } });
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
  const body = await check({ targetAfterCompare: true });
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
