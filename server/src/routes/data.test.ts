import { test, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Fastify from 'fastify';

/*
 * A record update or delete must never be submitted twice. These tests drive the real routes and
 * API client, standing in only for the network, the token and `sf`.
 */

// Describes are cached to disk, so point the app home elsewhere before anything reads it.
const home = await mkdtemp(path.join(os.tmpdir(), 'sfdc-data-test-'));
process.env.SF_CONSOLE_HOME = home;
const { dataRoutes } = await import('./data.js');
const { authProvider, cli } = await import('./shared.js');

const originals = { fetch: globalThis.fetch, auth: authProvider.auth, execute: cli.execute };
afterEach(() => {
  globalThis.fetch = originals.fetch;
  authProvider.auth = originals.auth;
  cli.execute = originals.execute;
});
after(() => rm(home, { recursive: true, force: true }));

const ID_A = '001000000000001AAA';
const ID_B = '001000000000002AAA';
const describe = { fields: [{ name: 'Name', updateable: true }] };

const lost = async (): Promise<Response> => {
  throw new TypeError('fetch failed');
};
const unavailable = async () => new Response('Service Unavailable', { status: 503 });
const expired = async () =>
  new Response(JSON.stringify([{ errorCode: 'INVALID_SESSION_ID', message: 'Session expired' }]), { status: 401 });
const done = async () => new Response(null, { status: 204 });

/** `write` answers the PATCH or DELETE; the describe an update needs is always served. */
async function call(url: string, payload: object, write: (url: string) => Promise<Response>, { token = true } = {}) {
  const cliWrites: string[][] = [];
  globalThis.fetch = (async (input: unknown, init?: RequestInit) =>
    init?.method ? write(String(input)) : new Response(JSON.stringify(describe), { status: 200 })) as typeof fetch;
  authProvider.auth = async () =>
    token ? { username: 'u', accessToken: 't', instanceUrl: 'https://example.invalid', apiVersion: '65.0' } : undefined;
  cli.execute = async (args: string[]) => {
    if (args[0] !== 'data') return describe;
    cliWrites.push(args);
    return { success: true, via: 'cli' };
  };
  const app = Fastify();
  await app.register(dataRoutes);
  const response = await app.inject({ method: 'POST', url, payload });
  await app.close();
  return { status: response.statusCode, body: response.json(), cliWrites: cliWrites.length };
}

const update = (write: (url: string) => Promise<Response>, options?: { token: boolean }) =>
  call('/api/data/record/update', { org: 'dev', sobject: 'Account', recordId: ID_A, changes: { Name: 'x' } }, write, options);

const remove = (ids: string[], write: (url: string) => Promise<Response>, options?: { token: boolean }) =>
  call(
    '/api/data/records/delete',
    { org: 'dev', sobject: 'Account', recordIds: ids, confirmation: `DELETE ${ids.length} RECORDS FROM Account` },
    write,
    options,
  );

test('an update whose connection is lost is reported, not re-sent through the CLI', async () => {
  const result = await update(lost);
  assert.equal(result.cliWrites, 0);
  assert.equal(result.status, 502);
  assert.match(result.body.message, /may have run/i);
});

test('an update answered by a gateway error is not re-sent through the CLI', async () => {
  const result = await update(unavailable);
  assert.equal(result.cliWrites, 0);
  assert.equal(result.status, 502);
});

test('an update rejected for an expired session is sent once through the CLI', async () => {
  const result = await update(expired);
  assert.equal(result.cliWrites, 1);
  assert.equal(result.body.via, 'cli');
});

test('with no token an update is sent once through the CLI', async () => {
  const result = await update(done, { token: false });
  assert.equal(result.cliWrites, 1);
});

test('a delete whose connection is lost is listed as failed, and the rest still run', async () => {
  const result = await remove([ID_A, ID_B], async (url) => (url.endsWith(ID_A) ? lost() : done()));
  assert.equal(result.cliWrites, 0);
  assert.deepEqual(result.body.deleted, [ID_B]);
  assert.equal(result.body.failed[0].id, ID_A);
  assert.match(result.body.failed[0].error, /may have run/i);
});

test('a delete answered by a gateway error is not re-sent through the CLI', async () => {
  const result = await remove([ID_A], unavailable);
  assert.equal(result.cliWrites, 0);
  assert.deepEqual(result.body.deleted, []);
});

test('a delete rejected for an expired session is sent once through the CLI', async () => {
  const result = await remove([ID_A], expired);
  assert.equal(result.cliWrites, 1);
  assert.deepEqual(result.body.deleted, [ID_A]);
});

test('with no token a delete is sent once through the CLI', async () => {
  const result = await remove([ID_A], done, { token: false });
  assert.equal(result.cliWrites, 1);
});

test('a request the org refused is reported in its own words, not as possibly run', async () => {
  const refused = async () =>
    new Response(JSON.stringify([{ errorCode: 'REQUEST_LIMIT_EXCEEDED', message: 'TotalRequests Limit exceeded.' }]), { status: 403 });
  const result = await update(refused);
  assert.equal(result.cliWrites, 0);
  assert.equal(result.body.message, 'TotalRequests Limit exceeded.');
});
