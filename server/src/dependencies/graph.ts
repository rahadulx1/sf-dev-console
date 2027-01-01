import type { CliRunner } from '../cli/CliRunner.js';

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
/** For these the index holds a name without its object or suffix, so full names come from the id. */
const NAMED_BY_ID = new Set(['CustomField', 'CustomObject', 'ValidationRule']);
const COLUMNS =
  'MetadataComponentId, MetadataComponentName, MetadataComponentType, RefMetadataComponentId, RefMetadataComponentName, RefMetadataComponentNamespace, RefMetadataComponentType';

const quote = (value: string) => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const list = (values: string[]) => `(${values.map(quote).join(', ')})`;
const short = (id: string) => id.slice(0, 15);
export const refKey = (ref: MemberRef) => `${ref.type}:${ref.fullName}`;

async function tooling(cli: Runner, org: string, query: string): Promise<Row[]> {
  const result = await cli.execute(['data', 'query', '--use-tooling-api', '--query', query, '--target-org', org], { timeoutMs: 180_000 });
  return result?.records ?? [];
}

const chunks = (values: string[]) => Array.from({ length: Math.ceil(values.length / BATCH) }, (_, i) => values.slice(i * BATCH, (i + 1) * BATCH));

/** The name the index files a component under. */
function indexName({ type, fullName }: MemberRef): string {
  if (!NAMED_BY_ID.has(type)) return fullName;
  return fullName.slice(fullName.lastIndexOf('.') + 1).replace(/__c$/, '');
}

const qualified = (record: Row, name: string) => (record.NamespacePrefix ? `${record.NamespacePrefix}__${name}` : name);

/** Full names for ids of the types in NAMED_BY_ID, keyed by the first 15 characters of the id. */
async function fullNames(cli: Runner, org: string, ids: Map<string, Set<string>>): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const records = async (table: string, columns: string, wanted: Iterable<string>) => {
    const rows: Row[] = [];
    for (const batch of chunks([...wanted])) rows.push(...(await tooling(cli, org, `SELECT ${columns} FROM ${table} WHERE Id IN ${list(batch)}`)));
    return rows;
  };

  const fields = await records('CustomField', 'Id, DeveloperName, NamespacePrefix, TableEnumOrId', ids.get('CustomField') ?? []);
  // A field on a custom object names the object by id, a standard one by name.
  const objectIds = new Set<string>(ids.get('CustomObject') ?? []);
  for (const field of fields) if (String(field.TableEnumOrId).startsWith('01I')) objectIds.add(field.TableEnumOrId);
  const objects = new Map<string, string>();
  for (const object of await records('CustomObject', 'Id, DeveloperName, NamespacePrefix', objectIds)) {
    const name = `${qualified(object, object.DeveloperName)}__c`;
    objects.set(short(object.Id), name);
    names.set(short(object.Id), name);
  }
  for (const field of fields) {
    const table = String(field.TableEnumOrId);
    const object = table.startsWith('01I') ? objects.get(short(table)) : table;
    if (object) names.set(short(field.Id), `${object}.${qualified(field, field.DeveloperName)}__c`);
  }
  for (const rule of await records('ValidationRule', 'Id, ValidationName, NamespacePrefix, EntityDefinition.QualifiedApiName', ids.get('ValidationRule') ?? [])) {
    const object = rule.EntityDefinition?.QualifiedApiName;
    if (object) names.set(short(rule.Id), `${object}.${qualified(rule, rule.ValidationName)}`);
  }
  return names;
}

/**
 * Walks Salesforce's dependency index from `roots` to everything they refer to, directly or not.
 * Throws when a query fails: an empty answer must only ever mean there is nothing to find.
 */
export async function findReferences(cli: Runner, org: string, roots: MemberRef[]) {
  const found = new Map<string, Found>();
  const unavailable = new Map<string, Unavailable>();
  const rootKeys = new Set(roots.map(refKey));
  /** Which component each id stands for, so later levels can say who needs what. */
  const keysById = new Map<string, string>();
  const queried = new Set<string>();
  let truncated = false;

  async function rows(values: string[], where: (batch: string[]) => string): Promise<Row[]> {
    const out: Row[] = [];
    const run = async (batch: string[]) => {
      const answer = await tooling(cli, org, `SELECT ${COLUMNS} FROM MetadataComponentDependency WHERE ${where(batch)}`);
      if (answer.length < ROW_LIMIT) return void out.push(...answer);
      if (batch.length === 1) {
        truncated = true;
        return void out.push(...answer);
      }
      const half = Math.ceil(batch.length / 2);
      await run(batch.slice(0, half));
      await run(batch.slice(half));
    };
    for (const batch of chunks(values)) await run(batch);
    return out;
  }

  function wantedIds(entries: { type: string; id: string }[]) {
    const ids = new Map<string, Set<string>>();
    for (const { type, id } of entries) if (NAMED_BY_ID.has(type)) ids.set(type, (ids.get(type) ?? new Set()).add(id));
    return ids;
  }

  /** Records what the rows refer to, and returns the ids not yet walked. */
  async function follow(answer: Row[]): Promise<string[]> {
    const usable = answer.filter((row) => row.RefMetadataComponentType !== 'StandardEntity' && keysById.has(short(row.MetadataComponentId)));
    const names = await fullNames(cli, org, wantedIds(usable.map((row) => ({ type: row.RefMetadataComponentType, id: row.RefMetadataComponentId }))));
    const next: string[] = [];
    for (const row of usable) {
      const type = String(row.RefMetadataComponentType);
      const raw = String(row.RefMetadataComponentName);
      const namespace = row.RefMetadataComponentNamespace;
      const skip = (reason: Unavailable['reason']) => {
        const name = namespace ? `${namespace}__${raw}` : raw;
        unavailable.set(`${type}:${name}`, { type, name, reason });
      };
      if (namespace) skip('managed package');
      else if (!/^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(type)) skip('unsupported type');
      else {
        const fullName = NAMED_BY_ID.has(type) ? names.get(short(row.RefMetadataComponentId)) : raw;
        if (!fullName) {
          skip('name not resolved');
          continue;
        }
        const key = refKey({ type, fullName });
        const id = short(row.RefMetadataComponentId);
        keysById.set(id, key);
        if (!queried.has(id)) {
          queried.add(id);
          next.push(row.RefMetadataComponentId);
        }
        if (rootKeys.has(key)) continue;
        const entry = found.get(key) ?? { type, fullName, neededBy: [] };
        const by = keysById.get(short(row.MetadataComponentId))!;
        if (!entry.neededBy.includes(by)) entry.neededBy.push(by);
        found.set(key, entry);
      }
    }
    return next;
  }

  const firstLevel: Row[] = [];
  for (const type of new Set(roots.map((root) => root.type))) {
    const wanted = roots.filter((root) => root.type === type);
    const answer = await rows([...new Set(wanted.map(indexName))], (batch) => `MetadataComponentType = ${quote(type)} AND MetadataComponentName IN ${list(batch)}`);
    const names = NAMED_BY_ID.has(type) ? await fullNames(cli, org, wantedIds(answer.map((row) => ({ type, id: row.MetadataComponentId })))) : undefined;
    for (const row of answer) {
      // Short names repeat across objects, so keep only the components actually selected.
      const key = refKey({ type, fullName: names ? (names.get(short(row.MetadataComponentId)) ?? '') : row.MetadataComponentName });
      if (!rootKeys.has(key)) continue;
      keysById.set(short(row.MetadataComponentId), key);
      queried.add(short(row.MetadataComponentId));
      firstLevel.push(row);
    }
  }

  let pending = await follow(firstLevel);
  while (pending.length) pending = await follow(await rows(pending, (batch) => `MetadataComponentId IN ${list(batch)}`));

  return { found: [...found.values()], unavailable: [...unavailable.values()], truncated };
}
