import type { FastifyInstance } from 'fastify';
import { cli, readFast, readSignal, runOnce, safeOrg, sfApi } from './shared.js';

/** Every run the org records, whoever started it and from wherever. */
const TEST_RUNS =
  'SELECT Id, AsyncApexJobId, Status, StartTime, EndTime, ClassesEnqueued, ClassesCompleted, MethodsEnqueued, MethodsCompleted, MethodsFailed, User.Name ' +
  'FROM ApexTestRunResult ORDER BY CreatedDate DESC LIMIT 10';
const UNFINISHED = new Set(['Holding', 'Queued', 'Preparing', 'Processing']);

const testRun = (record: any) => ({
  id: record.Id,
  jobId: record.AsyncApexJobId,
  status: record.Status,
  active: UNFINISHED.has(record.Status),
  user: record.User?.Name ?? 'Unknown user',
  startedAt: record.StartTime,
  endedAt: record.EndTime,
  classes: { done: record.ClassesCompleted ?? 0, total: record.ClassesEnqueued ?? 0 },
  methods: { done: record.MethodsCompleted ?? 0, total: record.MethodsEnqueued ?? 0, failed: record.MethodsFailed ?? 0 },
});

export async function apexRoutes(app: FastifyInstance) {
  app.post<{ Body: { org: string; code: string } }>('/api/apex/execute', async (req) => {
    if (!req.body.code?.trim() || req.body.code.length > 500_000) throw new Error('Invalid Apex');
    const org = safeOrg(req.body.org);
    /*
     * The SOAP Apex endpoint returns the compile result and the debug log together, which is
     * exactly what `sf apex run` reports — about 1.0s against 4.0s, on an action the user
     * triggers deliberately and waits on.
     *
     * Apex can change data, so this goes through `runOnce`: a script is never submitted twice.
     */
    return await runOnce(
      () => sfApi.executeAnonymous(org, req.body.code, { timeoutMs: 180_000 }),
      () => cli.execute(['apex', 'run', '--target-org', org], { stdin: req.body.code, timeoutMs: 180_000 }),
    );
  });

  app.get<{ Querystring: { org: string } }>('/api/tests/runs', async (req, reply) => {
    const org = safeOrg(req.query.org);
    const signal = readSignal(req, reply);
    const result: any = await readFast(
      () => sfApi.query(org, TEST_RUNS, { tooling: true, signal, timeoutMs: 60_000 }),
      () => cli.execute(['data', 'query', '--query', TEST_RUNS, '--target-org', org, '--use-tooling-api'], { timeoutMs: 60_000, signal }),
    );
    return { runs: (result.records ?? []).map(testRun) };
  });

  app.post<{ Body: { org: string; testLevel: string; tests?: string[]; coverage?: boolean } }>('/api/tests', async (req) => {
    const allowed = ['RunLocalTests', 'RunAllTestsInOrg', 'RunSpecifiedTests'];
    if (!allowed.includes(req.body.testLevel)) throw new Error('Invalid test level');
    const args = ['apex', 'run', 'test', '--target-org', safeOrg(req.body.org), '--test-level', req.body.testLevel, '--wait', '20'];
    if (req.body.testLevel === 'RunSpecifiedTests') {
      const tests = (req.body.tests || []).filter((x) => /^[A-Za-z0-9_.]+$/.test(x));
      if (!tests.length) throw new Error('Select at least one test');
      args.push('--tests', tests.join(','));
    }
    if (req.body.coverage) args.push('--code-coverage');
    return cli.execute(args, { timeoutMs: 25 * 60_000 });
  });
}
