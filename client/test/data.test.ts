import './dom.ts';
import assert from 'node:assert/strict';
import { beforeEach, describe, mock, test } from 'node:test';
import { createPinia, setActivePinia } from 'pinia';
import { effectScope, ref } from 'vue';
import { clearResources, invalidate, orgKey, useResource } from '../src/composables/useResource.ts';
import { useJobsStore } from '../src/stores/jobs.ts';
import { useOrgStore } from '../src/stores/org.ts';

/** A fetcher whose requests are answered by hand. */
function controlled<T = string>() {
  const requests: { signal: AbortSignal; resolve: (value: T) => void }[] = [];
  const fetcher = (signal: AbortSignal) =>
    new Promise<T>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      requests.push({ signal, resolve });
    });
  return { requests, fetcher };
}

const scopes: ReturnType<typeof effectScope>[] = [];
const subscribe = <T>(setup: () => T) => {
  const scope = effectScope();
  scopes.push(scope);
  return { value: scope.run(setup)!, leave: () => scope.stop() };
};
const settle = () => new Promise((done) => setImmediate(done));

beforeEach(() => {
  mock.timers.reset();
  for (const scope of scopes.splice(0)) scope.stop();
  clearResources('');
  localStorage.clear();
  setActivePinia(createPinia());
  (globalThis as any).fetch = async () => ({ ok: true, json: async () => ({}) });
});

describe('useResource', () => {
  test('shares one request between two subscribers', async () => {
    const { requests, fetcher } = controlled();
    const first = subscribe(() => useResource('org:a:x', fetcher));
    const second = subscribe(() => useResource('org:a:x', fetcher));
    assert.equal(requests.length, 1);
    assert.equal(first.value.pending.value, true);

    requests[0].resolve('rows');
    await settle();

    assert.equal(first.value.data.value, 'rows');
    assert.equal(second.value.data.value, 'rows');
    assert.equal(second.value.pending.value, false);
  });

  test('aborts 120 ms after the last subscriber leaves', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const { requests, fetcher } = controlled();
    const first = subscribe(() => useResource('org:a:x', fetcher));
    const second = subscribe(() => useResource('org:a:x', fetcher));

    first.leave();
    mock.timers.tick(200);
    assert.equal(requests[0].signal.aborted, false);

    second.leave();
    mock.timers.tick(119);
    assert.equal(requests[0].signal.aborted, false);
    mock.timers.tick(1);
    assert.equal(requests[0].signal.aborted, true);
  });

  test('serves cached data within ttl', async () => {
    mock.timers.enable({ apis: ['Date'], now: 1_000 });
    const { requests, fetcher } = controlled();
    const first = subscribe(() => useResource('org:a:x', fetcher, { ttl: 1000 }));
    requests[0].resolve('rows');
    await settle();
    first.leave();

    mock.timers.setTime(1_900);
    const again = subscribe(() => useResource('org:a:x', fetcher, { ttl: 1000 }));
    assert.equal(again.value.data.value, 'rows');
    assert.equal(requests.length, 1);
    again.leave();

    mock.timers.setTime(2_500);
    const later = subscribe(() => useResource('org:a:x', fetcher, { ttl: 1000 }));
    assert.equal(requests.length, 2);
    assert.equal(later.value.data.value, 'rows');
    assert.equal(later.value.revalidating.value, true);
  });

  test('follows its key and does nothing for a null one', () => {
    const { requests, fetcher } = controlled();
    const key = ref<string | null>(null);
    const resource = subscribe(() => useResource(key, fetcher));
    assert.equal(requests.length, 0);
    assert.equal(resource.value.pending.value, false);

    key.value = 'org:a:x';
    assert.equal(requests.length, 1);
    assert.equal(resource.value.pending.value, true);
  });

  test('invalidate reloads what is on screen', async () => {
    const { requests, fetcher } = controlled();
    const resource = subscribe(() => useResource('local:x', fetcher, { ttl: 60_000 }));
    requests[0].resolve('old');
    await settle();

    invalidate('local:');
    assert.equal(requests.length, 2);
    requests[1].resolve('new');
    await settle();
    assert.equal(resource.value.data.value, 'new');
  });

  test('clearing an entry that is still on screen loads it again', async () => {
    const { requests, fetcher } = controlled();
    const resource = subscribe(() => useResource('org:a:x', fetcher));

    clearResources('org:');
    await settle();
    assert.equal(requests.length, 2);
    requests[1].resolve('fresh');
    await settle();
    assert.equal(resource.value.data.value, 'fresh');
    assert.equal(resource.value.loading.value, false);
  });
});

describe('org store', () => {
  const orgs = [{ alias: 'dev', username: 'dev@example.com' }, { alias: 'uat', username: 'uat@example.com' }];

  test('prefers the server choice, then sf-org, then the first org', () => {
    const store = useOrgStore();
    store.setOrgs(orgs);
    assert.equal(store.orgId, 'dev');

    localStorage.setItem('sf-org', 'uat');
    setActivePinia(createPinia());
    const stored = useOrgStore();
    stored.setOrgs(orgs);
    assert.equal(stored.orgId, 'uat');
    stored.setOrgs(orgs, 'dev');
    assert.equal(stored.orgId, 'dev');
  });

  test('reads and keeps sf-selections', () => {
    localStorage.setItem('sf-selections', JSON.stringify([{ type: 'ApexClass', members: ['A', 'B'] }]));
    const store = useOrgStore();
    assert.equal(store.selectedCount, 2);

    store.selections = [{ type: 'Flow', members: ['*'] }];
    assert.equal(localStorage.getItem('sf-selections'), '[{"type":"Flow","members":["*"]}]');
  });

  test('switching org clears org: entries', async () => {
    const store = useOrgStore();
    store.setOrgs(orgs);
    const { requests, fetcher } = controlled();
    const page = subscribe(() => useResource(orgKey('dev', 'limits'), fetcher, { ttl: 60_000 }));
    requests[0].resolve('dev limits');
    await settle();
    page.leave();

    await store.selectOrg(orgs[1]);

    assert.equal(localStorage.getItem('sf-org'), 'uat');
    subscribe(() => useResource(orgKey('dev', 'limits'), fetcher, { ttl: 60_000 }));
    assert.equal(requests.length, 2, 'the cached dev entry is gone');
  });

  test('a late response from the old org is ignored', async () => {
    const store = useOrgStore();
    store.setOrgs(orgs);
    const { requests, fetcher } = controlled();
    const page = subscribe(() => useResource(() => orgKey(store.orgId, 'limits'), fetcher));

    await store.selectOrg(orgs[1]);
    assert.equal(requests.length, 2);
    requests[1].resolve('uat limits');
    await settle();
    requests[0].resolve('dev limits');
    await settle();

    assert.equal(page.value.data.value, 'uat limits');
    assert.equal(requests[0].signal.aborted, true);
  });
});

describe('jobs store', () => {
  test('finished job is dismissed after 20 s', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    const store = useJobsStore();
    store.trackDeploy({ id: 'a', org: 'dev', label: 'Deploy' });
    store.trackDeploy({ id: 'a', org: 'dev', label: 'Deploy' });
    assert.equal(store.jobs.length, 1);

    mock.timers.tick(60_000);
    assert.equal(store.jobs[0].status, 'running');

    store.updateDeploy('a', 'success', 'Succeeded');
    mock.timers.tick(19_999);
    assert.equal(store.jobs.length, 1);
    mock.timers.tick(1);
    assert.equal(store.jobs.length, 0);
  });
});
