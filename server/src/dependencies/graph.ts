import type { CliRunner } from '../cli/CliRunner.js';
import { ttl } from '../routes/shared.js';

export interface MemberRef {
  type: string;
  fullName: string;
}

export interface Found extends MemberRef {
  /** `Type:fullName` of everything that refers to this. */
  neededBy: string[];
}

export interface Unavailable {
  type: string;
  name: string;
  reason: 'managed package' | 'unsupported type' | 'name not resolved';
}

type Row = Record<string, any>;
type Runner = Pick<CliRunner, 'execute'>;

const BATCH = 100;
/** The most rows the Tooling API answers with for MetadataComponentDependency. */
const ROW_LIMIT = 2000;
/** The index holds these without their object or suffix, so its name cannot stand in for the full one. */
const NAME_IS_SHORT = new Set(['CustomField', 'CustomObject', 'ValidationRule']);
const COLUMNS = 'MetadataComponentId, RefMetadataComponentId, RefMetadataComponentName, RefMetadataComponentNamespace, RefMetadataComponentType';

const quote = (value: string) => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const short = (id: string) => id.slice(0, 15);
export const refKey = (ref: MemberRef) => `${ref.type}:${ref.fullName}`;

const chunks = (values: string[]) => Array.from({ length: Math.ceil(values.length / BATCH) }, (_, i) => values.slice(i * BATCH, (i + 1) * BATCH));

/** Every type, child types included, that the org says it can retrieve. */
async function knownTypes(cli: Runner, org: string): Promise<Set<string>> {
  const result = await cli.execute(['org', 'list', 'metadata-types', '--target-org', org], {
    timeoutMs: 180_000,
    cache: { key: `orgs:${org}:metadata-types`, ttlMs: ttl.metadataTypes },
  });
  return new Set<string>((result?.metadataObjects ?? result ?? []).flatMap((entry: any) => [entry.xmlName ?? entry.name, ...(entry.childXmlNames ?? [])]));
}

/**
 * Walks Salesforce's dependency index from `roots` to everything they refer to, directly or not.
 * The index can only be filtered by id, so ids and full names both come from listing the org's
 * metadata. Throws when a query fails: an empty answer must only ever mean there is nothing to find.
 */
export async function findReferences(cli: Runner, org: string, roots: MemberRef[], { signal }: { signal?: AbortSignal } = {}) {
  const found = new Map<string, Found>();
  const unavailable = new Map<string, Unavailable>();
  const rootKeys = new Set(roots.map(refKey));
  /** Which component each id stands for, so later levels can say who needs what. */
  const keysById = new Map<string, string>();
  const queried = new Set<string>();
  let truncated = false;

  const listings = new Map<string, { idByName: Map<string, string>; nameById: Map<string, string> }>();
  async function listing(type: string) {
    let entry = listings.get(type);
    if (entry) return entry;
    entry = { idByName: new Map(), nameById: new Map() };
    listings.set(type, entry);
    let result: any;
    try {
      // Shared by other requests, so one of them going away must not cancel it: no signal.
      result = await cli.execute(['org', 'list', 'metadata', '--metadata-type', type, '--target-org', org], {
        timeoutMs: 180_000,
        cache: { key: `orgs:${org}:metadata:${type}`, ttlMs: ttl.metadataComponents },
      });
    } catch {
      // Foldered types cannot be listed this way. Their names are reported or verified instead.
      return entry;
    }
    for (const item of [result?.metadata ?? result ?? []].flat()) {
      if (!item?.fullName || !item.id) continue;
      entry.idByName.set(item.fullName, item.id);
      entry.nameById.set(short(item.id), item.fullName);
    }
    return entry;
  }

  async function rows(ids: string[]): Promise<Row[]> {
    const out: Row[] = [];
    const run = async (batch: string[]) => {
      const query = `SELECT ${COLUMNS} FROM MetadataComponentDependency WHERE MetadataComponentId IN (${batch.map(quote).join(', ')})`;
      const result = await cli.execute(['data', 'query', '--use-tooling-api', '--query', query, '--target-org', org], { timeoutMs: 180_000, signal });
      const answer: Row[] = result?.records ?? [];
      if (answer.length < ROW_LIMIT) return void out.push(...answer);
      if (batch.length === 1) {
        truncated = true;
        return void out.push(...answer);
      }
      const half = Math.ceil(batch.length / 2);
      await run(batch.slice(0, half));
      await run(batch.slice(half));
    };
    for (const batch of chunks(ids)) await run(batch);
    return out;
  }

  const types = await knownTypes(cli, org);

  /** Records what the rows refer to, and returns the ids not yet walked. */
  async function follow(answer: Row[]): Promise<string[]> {
    const next: string[] = [];
    for (const row of answer) {
      const by = keysById.get(short(row.MetadataComponentId));
      const type = String(row.RefMetadataComponentType);
      if (!by || type === 'StandardEntity') continue;
      const raw = String(row.RefMetadataComponentName);
      const namespace = row.RefMetadataComponentNamespace;
      const skip = (reason: Unavailable['reason']) => {
        const name = namespace ? `${namespace}__${raw}` : raw;
        unavailable.set(`${type}:${name}`, { type, name, reason });
      };
      if (namespace) skip('managed package');
      else if (!types.has(type)) skip('unsupported type');
      else {
        const id = short(row.RefMetadataComponentId);
        const fullName = (await listing(type)).nameById.get(id) ?? (NAME_IS_SHORT.has(type) ? undefined : raw);
        if (!fullName) {
          skip('name not resolved');
          continue;
        }
        const key = refKey({ type, fullName });
        keysById.set(id, key);
        if (!queried.has(id)) {
          queried.add(id);
          next.push(row.RefMetadataComponentId);
        }
        if (rootKeys.has(key)) continue;
        const entry = found.get(key) ?? { type, fullName, neededBy: [] };
        if (!entry.neededBy.includes(by)) entry.neededBy.push(by);
        found.set(key, entry);
      }
    }
    return next;
  }

  const unchecked: MemberRef[] = [];
  let pending: string[] = [];
  for (const root of roots) {
    const id = types.has(root.type) ? (await listing(root.type)).idByName.get(root.fullName) : undefined;
    if (!id) {
      unchecked.push(root);
      continue;
    }
    keysById.set(short(id), refKey(root));
    queried.add(short(id));
    pending.push(id);
  }
  while (pending.length) pending = await follow(await rows(pending));

  return { found: [...found.values()], unavailable: [...unavailable.values()], unchecked, truncated };
}
