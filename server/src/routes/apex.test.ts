import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { apexRoutes } from './apex.js';
import { authProvider, cli } from './shared.js';

/*
 * Anonymous Apex changes org data, so one request must never run the script twice. These tests
 * drive the real route and API client, standing in only for the network, the token and `sf`.
 */

const originals = { fetch: globalThis.fetch, auth: authProvider.auth, execute: cli.execute };
afterEach(() => {
  globalThis.fetch = originals.fetch;
  authProvider.auth = originals.auth;
  cli.execute = originals.execute;
});

const soapSuccess = (log: string) =>
  '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">' +
  `<soapenv:Header><DebuggingInfo><debugLog>${log}</debugLog></DebuggingInfo></soapenv:Header>` +
  '<soapenv:Body><executeAnonymousResponse><result><compiled>true</compiled><success>true</success>' +
  '</result></executeAnonymousResponse></soapenv:Body></soapenv:Envelope>';

async function run(fetchImpl: () => Promise<Response>, { token = true } = {}) {
  let cliRuns = 0;
  globalThis.fetch = fetchImpl as typeof fetch;
  authProvider.auth = async () =>
    token ? { username: 'u', accessToken: 't', instanceUrl: 'https://example.invalid', apiVersion: '65.0' } : undefined;
  cli.execute = async () => {
    cliRuns++;
    return { success: true, via: 'cli' };
  };
  const app = Fastify();
  await app.register(apexRoutes);
  const response = await app.inject({ method: 'POST', url: '/api/apex/execute', payload: { org: 'dev', code: 'insert a;' } });
  await app.close();
  return { status: response.statusCode, body: response.json(), cliRuns };
}

test('a connection lost after sending Apex is reported, not re-run through the CLI', async () => {
  const result = await run(async () => {
    throw new TypeError('fetch failed');
  });
  assert.equal(result.cliRuns, 0);
  assert.equal(result.status, 502);
  assert.match(result.body.message ?? result.body.error, /may have run/i);
});

test('a gateway error with no SOAP fault is not re-run through the CLI', async () => {
  const result = await run(async () => new Response('Service Unavailable', { status: 503 }));
  assert.equal(result.cliRuns, 0);
  assert.equal(result.status, 502);
});

test('a debug log mentioning INVALID_SESSION_ID is a successful run, not an expired session', async () => {
  const result = await run(async () => new Response(soapSuccess('USER_DEBUG INVALID_SESSION_ID'), { status: 200 }));
  assert.equal(result.cliRuns, 0);
  assert.equal(result.body.success, true);
});

test('an expired session ran nothing, so the CLI runs the Apex once', async () => {
  const fault = '<faultcode>sf:INVALID_SESSION_ID</faultcode><faultstring>INVALID_SESSION_ID: expired</faultstring>';
  const result = await run(async () => new Response(fault, { status: 500 }));
  assert.equal(result.cliRuns, 1);
  assert.equal(result.body.via, 'cli');
});

test('with no token the CLI runs the Apex once', async () => {
  const result = await run(async () => new Response('', { status: 200 }), { token: false });
  assert.equal(result.cliRuns, 1);
});

test('test runs in the org are reported with their progress', async () => {
  let asked = '';
  const base = { Id: '05m1', AsyncApexJobId: '7071', StartTime: '2026-06-01T10:00:00.000+0000', EndTime: null, User: { Name: 'Grace' } };
  authProvider.auth = async () => ({ username: 'u', accessToken: 't', instanceUrl: 'https://example.invalid', apiVersion: '65.0' });
  globalThis.fetch = (async (url: string) => {
    asked = decodeURIComponent(url);
    return new Response(JSON.stringify({
      done: true,
      records: [
        { ...base, Status: 'Processing', ClassesEnqueued: 20, ClassesCompleted: 5, MethodsEnqueued: 100, MethodsCompleted: 30, MethodsFailed: 4 },
        { ...base, Status: 'Aborted', ClassesEnqueued: null, ClassesCompleted: null, MethodsEnqueued: null, MethodsCompleted: null, MethodsFailed: null, User: null },
      ],
    }), { status: 200 });
  }) as typeof fetch;
  const app = Fastify();
  await app.register(apexRoutes);
  const response = await app.inject({ method: 'GET', url: '/api/tests/runs?org=dev' });
  await app.close();

  assert.match(asked, /\/tooling\/query.*FROM ApexTestRunResult/);
  const [first, second] = response.json().runs;
  assert.deepEqual(first, {
    id: '05m1', jobId: '7071', status: 'Processing', active: true, user: 'Grace',
    startedAt: base.StartTime, endedAt: null,
    classes: { done: 5, total: 20 }, methods: { done: 30, total: 100, failed: 4 },
  });
  assert.equal(second.active, false);
  assert.deepEqual(second.methods, { done: 0, total: 0, failed: 0 });
});
