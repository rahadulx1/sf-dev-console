import { computed, shallowRef, toValue, watch, type ComputedRef, type MaybeRefOrGetter } from 'vue';
import { isAbort } from '@/lib/api';

/*
 * A small cache for read-only org data.
 *
 * Every `sf` invocation costs a fresh Node boot (roughly 1-3 seconds), so re-fetching on
 * every page mount made navigation feel broken. Entries live here keyed by request, shared
 * across components, with three properties that matter:
 *
 *   - de-duplication: concurrent subscribers to the same key await one request;
 *   - stale-while-revalidate: cached data renders immediately while a refresh runs;
 *   - cancellation: when the last subscriber leaves, the request is aborted, which kills
 *     the `sf` child process on the server rather than leaving it to finish unwatched.
 */

type Fetcher<T> = (signal: AbortSignal) => Promise<T>;

interface Entry {
  value?: unknown;
  error?: Error;
  /** Epoch millis of the last successful load; 0 means never loaded. */
  updatedAt: number;
  loading: boolean;
  promise?: Promise<unknown>;
  controller?: AbortController;
  fetcher?: Fetcher<unknown>;
  listeners: Set<() => void>;
  abortTimer?: ReturnType<typeof setTimeout>;
}

const entries = new Map<string, Entry>();

/**
 * Navigating away and straight back is common. Waiting a beat before cancelling avoids
 * throwing away a request that is about to be wanted again.
 */
const ABORT_GRACE_MS = 120;

function entryOf(key: string): Entry {
  let entry = entries.get(key);
  if (!entry) {
    entry = { updatedAt: 0, loading: false, listeners: new Set() };
    entries.set(key, entry);
  }
  return entry;
}

function emit(entry: Entry) {
  for (const listener of [...entry.listeners]) listener();
}

function load(entry: Entry, fetcher: Fetcher<unknown>): Promise<unknown> {
  if (entry.promise) return entry.promise;
  const controller = new AbortController();
  entry.controller = controller;
  entry.fetcher = fetcher;
  entry.loading = true;
  entry.error = undefined;
  emit(entry);

  const promise: Promise<unknown> = fetcher(controller.signal)
    .then((value) => {
      // A response that arrives after the request was dropped is not wanted any more.
      if (controller.signal.aborted) return value;
      entry.value = value;
      entry.error = undefined;
      entry.updatedAt = Date.now();
      return value;
    })
    .catch((error) => {
      // An abort is a deliberate cancellation, not a failure worth showing.
      if (!isAbort(error)) entry.error = error instanceof Error ? error : new Error(String(error));
      throw error;
    })
    .finally(() => {
      if (entry.promise !== promise) return;
      entry.promise = undefined;
      entry.controller = undefined;
      entry.loading = false;
      emit(entry);
    });

  entry.promise = promise;
  return promise;
}

const start = (entry: Entry, fetcher: Fetcher<unknown>) => void load(entry, fetcher).catch(() => {});

/**
 * Marks matching entries stale. Entries on screen reload immediately; the rest reload the next
 * time something subscribes. Used after a mutation and from the refresh control.
 */
export function invalidate(prefix: string) {
  for (const [key, entry] of entries) {
    if (!key.startsWith(prefix)) continue;
    entry.updatedAt = 0;
    if (entry.listeners.size && entry.fetcher && !entry.promise) start(entry, entry.fetcher);
    else emit(entry);
  }
}

/** Drops matching entries entirely, including any cached value. */
export function clearResources(prefix: string) {
  for (const [key, entry] of entries) {
    if (!key.startsWith(prefix)) continue;
    entry.controller?.abort();
    // Forget the aborted request, or the reload below would be handed it back.
    entry.promise = undefined;
    entry.controller = undefined;
    entry.loading = false;
    entry.value = undefined;
    entry.error = undefined;
    entry.updatedAt = 0;
    if (entry.listeners.size && entry.fetcher) start(entry, entry.fetcher);
    else entries.delete(key);
  }
}

export interface Resource<T> {
  data: ComputedRef<T | undefined>;
  error: ComputedRef<Error | undefined>;
  /** True only while a request is in flight. Cached data may be present at the same time. */
  loading: ComputedRef<boolean>;
  /** True on the first load, when there is nothing to show yet. */
  pending: ComputedRef<boolean>;
  /** True when data is being shown from cache while a refresh runs. */
  revalidating: ComputedRef<boolean>;
  updatedAt: ComputedRef<number>;
  refresh: () => void;
  /** Replaces the cached value locally, e.g. after deleting rows from a result set. */
  set: (value: T) => void;
}

/** Subscribes the surrounding effect scope to `key`. A null key subscribes to nothing. */
export function useResource<T>(
  key: MaybeRefOrGetter<string | null>,
  fetcher: (signal: AbortSignal) => Promise<T>,
  options: { ttl?: number } = {},
): Resource<T> {
  const ttl = options.ttl ?? 0;
  const version = shallowRef(0);
  let changes = 0;
  const changed = () => {
    version.value = ++changes;
  };

  watch(
    () => toValue(key),
    (current, _previous, onCleanup) => {
      if (!current) return;
      const entry = entryOf(current);
      clearTimeout(entry.abortTimer);
      entry.abortTimer = undefined;
      entry.listeners.add(changed);

      const fresh = entry.updatedAt > 0 && Date.now() - entry.updatedAt < ttl;
      if (!fresh && !entry.promise) start(entry, fetcher);
      changed();

      onCleanup(() => {
        entry.listeners.delete(changed);
        if (entry.listeners.size || !entry.controller) return;
        entry.abortTimer = setTimeout(() => {
          entry.abortTimer = undefined;
          if (!entry.listeners.size) entry.controller?.abort();
        }, ABORT_GRACE_MS);
      });
    },
    // Synchronous, so a key that changes with the org moves before that org's cache is cleared.
    { immediate: true, flush: 'sync' },
  );

  /** The entry is a plain object; `version` is what tells the computed values to look again. */
  const read = <V>(pick: (entry: Entry | undefined, hasValue: boolean) => V) =>
    computed(() => {
      void version.value;
      const current = toValue(key);
      const entry = current ? entries.get(current) : undefined;
      return pick(entry, !!entry && (entry.updatedAt > 0 || entry.value !== undefined));
    });

  return {
    data: read((entry) => entry?.value as T | undefined),
    error: read((entry) => entry?.error),
    loading: read((entry) => !!entry?.loading),
    pending: read((entry, hasValue) => !!entry && !hasValue && !entry.error && (entry.loading || entry.updatedAt === 0)),
    revalidating: read((entry, hasValue) => !!entry?.loading && hasValue),
    updatedAt: read((entry) => entry?.updatedAt ?? 0),
    refresh() {
      const current = toValue(key);
      if (!current) return;
      const entry = entryOf(current);
      entry.updatedAt = 0;
      if (!entry.promise) start(entry, fetcher);
    },
    set(value: T) {
      const current = toValue(key);
      if (!current) return;
      const entry = entryOf(current);
      entry.value = value;
      entry.updatedAt = Date.now();
      emit(entry);
    },
  };
}

/** Cache keys are prefixed with the org so switching orgs can drop them all at once. */
export function orgKey(orgId: string, ...parts: (string | number | boolean)[]) {
  return ['org', orgId, ...parts].join(':');
}
