import type { FastifyInstance } from 'fastify';
import path from 'node:path';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { buildManifest } from '../manifest.js';
import { diffLines } from '../diff.js';
import { findReferences, refKey, type Found, type MemberRef, type Unavailable } from '../dependencies/graph.js';
import { CONTAINED, childMembers, fieldReferences, memberBlock, memberContent, rowMembers } from '../dependencies/members.js';
import {
  buildDeployArgs,
  buildDeployScope,
  buildRetrieveArgs,
  compareComponentGroups,
  groupMetadataFiles,
  hashGroups,
  includeFieldLevelSecurity,
  includeRequiredFieldSecurityKeys,
  safeSelections,
  safeTestLevel,
  safeTests,
  scanDependencies,
  stripUnpackagedWrapper,
  type ComparisonRow,
  type ComponentGroup,
  type ComponentGroupText,
  type Dependency,
} from '../orgDeployCompare.js';
import { getState, updateState, workspace } from '../state/store.js';
import type { CliRunner } from '../cli/CliRunner.js';
import type { OrgDeployRecord, Selection } from '../types.js';
import { cli as sharedCli, readSignal, safeOrg, safeType, safeUuid, ttl } from './shared.js';

interface StoredComparison {
  id: string;
  sourceOrg: string;
  targetOrg: string;
  targetAvailable: boolean;
  targetError?: string;
  baseDir: string;
  sourceDir: string;
  targetDir: string;
  rows: ComparisonRow[];
  /** What the user asked to compare, before field-level security was added. */
  selections: Selection[];
}

const MAX_COMPARISONS = 3;
const comparisons = new Map<string, StoredComparison>();

function storeComparison(entry: StoredComparison) {
  comparisons.set(entry.id, entry);
  const keys = [...comparisons.keys()];
  while (keys.length > MAX_COMPARISONS) {
    const oldest = keys.shift()!;
    const evicted = comparisons.get(oldest);
    comparisons.delete(oldest);
    if (evicted) void rm(evicted.baseDir, { recursive: true, force: true }).catch(() => {});
  }
}

/** Lists every file under `rootDir` as a path relative to it, using forward slashes regardless of OS. */
async function listFiles(rootDir: string): Promise<string[]> {
  let entries: import('node:fs').Dirent[];
  try {
    entries = await readdir(rootDir, { recursive: true, withFileTypes: true });
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const parent = (entry as any).parentPath ?? (entry as any).path ?? rootDir;
    files.push(path.relative(rootDir, path.join(parent, entry.name)).replaceAll('\\', '/'));
  }
  return files;
}

async function loadTypeDirMap(runner: Pick<CliRunner, 'execute'>, org: string): Promise<Record<string, string>> {
  const result = await runner.execute(['org', 'list', 'metadata-types', '--target-org', org], {
    timeoutMs: 180_000,
    cache: { key: `orgs:${org}:metadata-types`, ttlMs: ttl.metadataTypes },
  });
  const map: Record<string, string> = { objects: 'CustomObject' };
  for (const entry of result.metadataObjects || result || []) {
    const name = entry.xmlName || entry.name;
    if (name && entry.directoryName) map[entry.directoryName] = name;
  }
  return map;
}

async function loadApexClassNames(runner: Pick<CliRunner, 'execute'>, org: string): Promise<Set<string> | null> {
  try {
    const result = await runner.execute(['org', 'list', 'metadata', '--metadata-type', 'ApexClass', '--target-org', org], {
      timeoutMs: 60_000,
      cache: { key: `orgs:${org}:metadata:ApexClass`, ttlMs: ttl.metadataComponents },
    });
    const list = Array.isArray(result) ? result : result.metadata || [];
    return new Set(list.map((m: any) => m.fullName).filter(Boolean));
  } catch {
    return null;
  }
}

async function readGroupsText(groups: ComponentGroup[], rootDir: string): Promise<ComponentGroupText[]> {
  const out: ComponentGroupText[] = [];
  for (const group of groups) {
    let text = '';
    for (const file of group.files) {
      if (!/\.(cls|trigger|js|xml)$/i.test(file)) continue;
      try {
        const buffer = await readFile(path.join(rootDir, file));
        if (buffer.length <= 200_000 && !buffer.includes(0)) text += `${buffer.toString('utf8')}\n`;
      } catch {
        // A file that vanished between listing and reading contributes nothing to the scan.
      }
    }
    out.push({ ...group, text });
  }
  return out;
}

async function readTextForDiff(filePath: string): Promise<string | null | undefined> {
  let buffer: Buffer;
  try {
    buffer = await readFile(filePath);
  } catch {
    return undefined;
  }
  if (buffer.length > 300_000 || buffer.includes(0)) return null;
  return buffer.toString('utf8');
}

/** Retrieves the candidates from both orgs and keeps those the destination lacks or has differently. */
async function compareCandidates(
  cli: Pick<CliRunner, 'execute'>,
  comparison: StoredComparison,
  candidates: Found[],
  typeDirMap: Record<string, string>,
  signal: AbortSignal,
) {
  const dir = path.join(comparison.baseDir, `dependencies-${randomUUID()}`);
  const manifestPath = path.join(dir, 'package.xml');
  await mkdir(dir, { recursive: true });
  const types = [...new Set(candidates.map((candidate) => candidate.type))];
  await writeFile(
    manifestPath,
    buildManifest(types.map((type) => ({ type, members: candidates.filter((c) => c.type === type).map((c) => c.fullName) }))),
  );
  try {
    for (const [org, side] of [[comparison.sourceOrg, 'source'], [comparison.targetOrg, 'target']]) {
      try {
        const result = await cli.execute(buildRetrieveArgs(manifestPath, org, path.join(dir, side)), { cwd: workspace, timeoutMs: 10 * 60_000, signal });
        // Under --json the CLI reports a failed retrieval as an ordinary result with nothing in it.
        if (result?.success !== true && result?.status !== 'Succeeded') throw new Error(result?.errorMessage || `the retrieval ${result?.status || 'failed'}`);
      } catch (error) {
        throw new Error(`Could not read ${org}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const dependencies: (Found & { status: 'missing' | 'different' })[] = [];
    const unresolved: Unavailable[] = [];
    const referenced: Found[] = [];
    for (const candidate of candidates) {
      const source = await memberContent(path.join(dir, 'source'), candidate, typeDirMap);
      if (source === undefined) {
        unresolved.push({ type: candidate.type, name: candidate.fullName, reason: 'name not resolved' });
        continue;
      }
      const target = await memberContent(path.join(dir, 'target'), candidate, typeDirMap);
      if (target === source) continue;
      dependencies.push({ ...candidate, status: target === undefined ? 'missing' : 'different' });
      if (candidate.type !== 'CustomField') continue;
      const xml = (await memberBlock(path.join(dir, 'source'), candidate)) ?? '';
      referenced.push(...fieldReferences(xml).map((ref) => ({ ...ref, neededBy: [refKey(candidate)] })));
    }
    return { dependencies, unresolved, referenced };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

const names = (refs: MemberRef[]) => refs.map((ref) => `${ref.type} ${ref.fullName}`).join(', ');

async function checkDependencies(cli: Pick<CliRunner, 'execute'>, comparison: StoredComparison, keys: string[], signal: AbortSignal) {
  const ticked = comparison.rows.filter(
    (row) =>
      row.sourceExists && keys.includes(row.key) &&
      // Security files are added for field-level security; what they mention is not a dependency.
      row.type !== 'Profile' && row.type !== 'PermissionSet' && !row.type.startsWith('Unknown'),
  );
  const roots: MemberRef[] = [];
  /** Files deployed in full, so everything inside them is already part of the deployment. */
  const wholeFiles = new Set<string>();
  /** What the ticked fields point at, with who points. */
  const references: Found[] = [];
  const pointsAt = async (field: MemberRef) => {
    const xml = (await memberBlock(comparison.sourceDir, field)) ?? '';
    references.push(...fieldReferences(xml).map((ref) => ({ ...ref, neededBy: [refKey(field)] })));
  };
  for (const row of ticked) {
    const members = rowMembers(row, comparison.selections);
    if (members.length === 1 && members[0].type === row.type && members[0].fullName === row.fullName) {
      for (const file of row.files) wholeFiles.add(stripUnpackagedWrapper(file.split('/')).join('/'));
      if (row.type === 'CustomObject') members.push(...(await childMembers(comparison.sourceDir, row.fullName)));
    }
    roots.push(...members);
    for (const member of members) if (member.type === 'CustomField') await pointsAt(member);
  }
  const deployed = new Set(roots.map(refKey));
  const problems: string[] = [];

  let found: Found[] = [];
  let unavailable: Unavailable[] = [];
  let truncated = false;
  try {
    const walked = await findReferences(cli, comparison.sourceOrg, roots, { signal });
    ({ found, unavailable, truncated } = walked);
    // A standard object has no id and no dependencies of its own; its fields are looked up separately.
    const unchecked = walked.unchecked.filter((ref) => ref.type !== 'CustomObject' || ref.fullName.includes('__'));
    if (unchecked.length) problems.push(`The dependencies of ${names(unchecked)} could not be looked up.`);
  } catch (error) {
    problems.push(`The dependency check did not run: ${error instanceof Error ? error.message : String(error)}`);
  }

  // The source scan still finds the common cases when the index cannot, or misses them.
  const merged = new Map<string, Found>();
  const merge = (item: Found) => {
    const entry = merged.get(refKey(item));
    if (!entry) return void merged.set(refKey(item), { ...item, neededBy: [...item.neededBy] });
    for (const by of item.neededBy) if (!entry.neededBy.includes(by)) entry.neededBy.push(by);
  };
  found.forEach(merge);
  references.forEach(merge);
  for (const dependency of scanDependencies(await readGroupsText(ticked, comparison.sourceDir), new Set(), null, null)) {
    if (dependency.relatedType === 'CustomField' && !dependency.relatedName.includes('.')) continue;
    const from = ticked.find((row) => row.key === dependency.from)!;
    merge({ type: dependency.relatedType, fullName: dependency.relatedName, neededBy: [refKey(from)] });
  }

  const alreadyDeployed = async (ref: MemberRef) => {
    if (deployed.has(refKey(ref))) return true;
    const file = CONTAINED[ref.type]?.file(ref.fullName);
    return !!file && wholeFiles.has(file) && (await memberBlock(comparison.sourceDir, ref)) !== undefined;
  };

  const dependencies: (Found & { status: 'missing' | 'different' })[] = [];
  const seen = new Set<string>();
  try {
    let queue = [...merged.values()];
    while (queue.length) {
      const candidates: Found[] = [];
      for (const item of queue) {
        if (seen.has(refKey(item))) continue;
        seen.add(refKey(item));
        if (!(await alreadyDeployed(item))) candidates.push(item);
      }
      if (!candidates.length) break;
      const compared = await compareCandidates(cli, comparison, candidates, await loadTypeDirMap(cli, comparison.sourceOrg), signal);
      dependencies.push(...compared.dependencies);
      unavailable = [...unavailable, ...compared.unresolved];
      // A field that has to come along may itself point at something that has to.
      queue = compared.referenced;
    }
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  }
  dependencies.sort((a, b) => a.type.localeCompare(b.type) || a.fullName.localeCompare(b.fullName));

  return { checked: !problems.length, problem: problems.join(' ') || undefined, truncated, dependencies, unavailable };
}

export async function orgDeployRoutes(app: FastifyInstance, opts: { cliOverride?: Pick<CliRunner, 'execute'> } = {}) {
  const cli = opts.cliOverride ?? sharedCli;

  app.post<{ Body: { sourceOrg: string; targetOrg: string; selections: unknown; apiVersion?: string } }>(
    '/api/org-deploy/compare',
    async (req) => {
      const sourceOrg = safeOrg(req.body.sourceOrg);
      const targetOrg = safeOrg(req.body.targetOrg);
      if (sourceOrg === targetOrg) throw new Error('Source and target orgs must be different');
      const requestedSelections = safeSelections(req.body.selections, safeType);
      const { selections, included: includedFieldLevelSecurity } = includeFieldLevelSecurity(requestedSelections);

      const id = randomUUID();
      const baseDir = path.join(workspace, 'org-deploy', id);
      const sourceDir = path.join(baseDir, 'source');
      const targetDir = path.join(baseDir, 'target');
      await mkdir(sourceDir, { recursive: true });
      await mkdir(targetDir, { recursive: true });
      const manifestPath = path.join(baseDir, 'package.xml');
      await writeFile(manifestPath, buildManifest(selections, req.body.apiVersion));

      await cli.execute(buildRetrieveArgs(manifestPath, sourceOrg, sourceDir), { cwd: workspace, timeoutMs: 10 * 60_000 });

      let targetAvailable = true;
      let targetError: string | undefined;
      try {
        await cli.execute(buildRetrieveArgs(manifestPath, targetOrg, targetDir), { cwd: workspace, timeoutMs: 10 * 60_000 });
      } catch (error) {
        targetAvailable = false;
        targetError = error instanceof Error ? error.message : String(error);
      }

      const typeDirMap = await loadTypeDirMap(cli, sourceOrg);
      const sourceFiles = await listFiles(sourceDir);
      const targetFiles = targetAvailable ? await listFiles(targetDir) : [];
      const sourceGroups = groupMetadataFiles(sourceFiles, typeDirMap);
      const targetGroups = targetAvailable ? groupMetadataFiles(targetFiles, typeDirMap) : [];
      const sourceHashes = await hashGroups(sourceGroups, sourceDir);
      const targetHashes = targetAvailable ? await hashGroups(targetGroups, targetDir) : new Map<string, string>();
      const rows = compareComponentGroups(sourceGroups, targetGroups, sourceHashes, targetHashes, targetAvailable);

      const selectedFullNames = new Set(sourceGroups.map((g) => g.fullName));
      const targetApexClasses = targetAvailable ? await loadApexClassNames(cli, targetOrg) : null;
      const textGroups = await readGroupsText(sourceGroups, sourceDir);
      const dependencies: Dependency[] = scanDependencies(textGroups, selectedFullNames, targetApexClasses, null);

      storeComparison({ id, sourceOrg, targetOrg, targetAvailable, targetError, baseDir, sourceDir, targetDir, rows, selections: requestedSelections });

      return { id, sourceOrg, targetOrg, targetAvailable, targetError, rows, dependencies, includedFieldLevelSecurity };
    },
  );

  app.get<{ Params: { id: string }; Querystring: { key: string } }>('/api/org-deploy/:id/diff', async (req) => {
    const comparison = comparisons.get(safeUuid(req.params.id));
    if (!comparison) throw new Error('This comparison has expired. Run Compare again.');
    const row = comparison.rows.find((r) => r.key === req.query.key);
    if (!row) throw new Error('Unknown component');

    const files = [];
    for (const file of row.files) {
      const sourceText = await readTextForDiff(path.join(comparison.sourceDir, file));
      const targetText = comparison.targetAvailable ? await readTextForDiff(path.join(comparison.targetDir, file)) : undefined;
      const binary = sourceText === null || targetText === null;
      const diff =
        !binary && typeof sourceText === 'string' && typeof targetText === 'string' ? diffLines(sourceText, targetText) : null;
      files.push({
        file,
        binary,
        tooLarge: !binary && diff === null && typeof sourceText === 'string' && typeof targetText === 'string',
        sourceText: binary ? undefined : sourceText,
        targetText: binary ? undefined : targetText,
        diff,
      });
    }
    return { key: row.key, type: row.type, fullName: row.fullName, targetAvailable: comparison.targetAvailable, files };
  });

  app.post<{ Params: { id: string }; Body: { keys: unknown } }>('/api/org-deploy/:id/dependencies', async (req, reply) => {
    const comparison = comparisons.get(safeUuid(req.params.id));
    if (!comparison) throw new Error('This comparison has expired. Run Compare again.');
    const keys = Array.isArray(req.body.keys) ? req.body.keys : [];
    return checkDependencies(cli, comparison, keys, readSignal(req, reply));
  });

  app.post<{ Body: { id: string; keys: string[]; destructiveKeys?: string[]; targetOrg: string } }>(
    '/api/org-deploy/preview',
    async (req) => {
      const comparison = comparisons.get(safeUuid(req.body.id));
      if (!comparison) throw new Error('This comparison has expired. Run Compare again.');
      const targetOrg = safeOrg(req.body.targetOrg);
      if (targetOrg !== comparison.targetOrg) throw new Error('Target org no longer matches the reviewed comparison');
      const knownKeys = new Set(comparison.rows.map((row) => row.key));
      let selectedKeys = new Set((req.body.keys || []).filter((key) => knownKeys.has(key)));
      const destructiveKeys = new Set(
        (req.body.destructiveKeys || []).filter((key) => comparison.rows.some((row) => row.key === key && row.status === 'missing-source')),
      );
      for (const key of destructiveKeys) selectedKeys.add(key);
      selectedKeys = includeRequiredFieldSecurityKeys(comparison.rows, selectedKeys);
      if (!selectedKeys.size) throw new Error('Select at least one reviewed component or explicit deletion');
      const rows = comparison.rows.filter((row) => selectedKeys.has(row.key));
      const scopeDir = path.join(comparison.baseDir, `preview-${randomUUID()}`);
      await buildDeployScope(comparison.sourceDir, rows, selectedKeys, scopeDir, destructiveKeys, comparison.selections);
      const packageXml = await readFile(path.join(scopeDir, 'package.xml'), 'utf8');
      let destructiveChangesPost: string | undefined;
      try {
        destructiveChangesPost = await readFile(path.join(scopeDir, 'destructiveChangesPost.xml'), 'utf8');
      } catch {
        // No explicit deletions were selected.
      }
      return {
        targetOrg,
        componentCount: rows.filter((row) => !destructiveKeys.has(row.key)).length,
        deletionCount: destructiveKeys.size,
        components: rows.filter((row) => !destructiveKeys.has(row.key)).map((row) => ({ type: row.type, fullName: row.fullName })),
        deletions: rows.filter((row) => destructiveKeys.has(row.key)).map((row) => ({ type: row.type, fullName: row.fullName })),
        packageXml,
        destructiveChangesPost,
      };
    },
  );

  app.post<{
    Body: {
      id: string;
      keys: string[];
      destructiveKeys?: string[];
      targetOrg: string;
      mode: 'validate' | 'deploy';
      testLevel?: string;
      tests?: string[];
    };
  }>('/api/org-deploy/deploy', async (req) => {
    const comparison = comparisons.get(safeUuid(req.body.id));
    if (!comparison) throw new Error('This comparison has expired. Run Compare again.');
    const targetOrg = safeOrg(req.body.targetOrg);
    if (targetOrg !== comparison.targetOrg) throw new Error('Target org no longer matches the reviewed comparison');

    const mode = req.body.mode === 'deploy' ? 'deploy' : 'validate';

    const knownKeys = new Set(comparison.rows.map((r) => r.key));
    const requested = Array.isArray(req.body.keys) ? req.body.keys : [];
    let selectedKeys = new Set(requested.filter((key) => knownKeys.has(key)));
    const requestedDestructive = Array.isArray(req.body.destructiveKeys) ? req.body.destructiveKeys : [];
    const destructiveKeys = new Set(
      requestedDestructive.filter((key) => comparison.rows.some((row) => row.key === key && row.status === 'missing-source')),
    );
    for (const key of destructiveKeys) selectedKeys.add(key);
    if (!selectedKeys.size) throw new Error('Select at least one reviewed component or explicit deletion');
    selectedKeys = includeRequiredFieldSecurityKeys(comparison.rows, selectedKeys);

    const testLevel = safeTestLevel(req.body.testLevel);
    const tests = safeTests(req.body.tests);
    if (testLevel === 'RunSpecifiedTests' && !tests.length) {
      throw new Error('Select at least one Apex test class for RunSpecifiedTests');
    }

    const selectedRows = comparison.rows.filter((row) => selectedKeys.has(row.key));
    const opId = randomUUID();
    const scopeDir = path.join(comparison.baseDir, `deploy-${opId}`);
    await mkdir(scopeDir, { recursive: true });
    await buildDeployScope(comparison.sourceDir, selectedRows, selectedKeys, scopeDir, destructiveKeys, comparison.selections);

    let targetIsSandbox = false;
    if (mode === 'validate') {
      const orgInfo = await cli.execute(['org', 'display', '--target-org', targetOrg], { timeoutMs: 120_000 });
      targetIsSandbox = !!orgInfo?.isSandbox;
    }
    const response = await cli.execute(buildDeployArgs(mode, scopeDir, targetOrg, testLevel, tests, targetIsSandbox), {
      cwd: workspace,
      timeoutMs: 120_000,
    });

    const record: OrgDeployRecord = {
      id: randomUUID(),
      sourceOrg: comparison.sourceOrg,
      targetOrg,
      targetIsSandbox,
      mode,
      status: 'running',
      jobId: response?.id || response?.jobId,
      componentCount: selectedRows.length,
      types: [...new Set(selectedRows.map((row) => row.type))],
      createdAt: new Date().toISOString(),
    };
    updateState((draft) => {
      draft.orgDeploys = [record, ...draft.orgDeploys].slice(0, 50);
    });

    return { record, response };
  });

  app.get('/api/org-deploy/history', async () => ({ orgDeploys: getState().orgDeploys }));

  app.patch<{ Params: { localId: string }; Body: { status: OrgDeployRecord['status']; detail?: string } }>(
    '/api/org-deploy/history/:localId',
    async (req) => {
      const allowed: OrgDeployRecord['status'][] = ['running', 'succeeded', 'failed', 'cancelled'];
      if (!allowed.includes(req.body.status)) throw new Error('Invalid status');
      updateState((draft) => {
        const record = draft.orgDeploys.find((r) => r.id === req.params.localId);
        if (record) {
          record.status = req.body.status;
          record.completedAt = new Date().toISOString();
          if (req.body.detail) record.error = req.body.detail;
        }
      });
      return { ok: true };
    },
  );
}
