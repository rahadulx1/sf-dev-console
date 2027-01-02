import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, expect, open, type App } from './app';

test('runs specified tests with coverage and shows the result', async ({ page, app }) => {
  await open(page, app, 'tests');
  await page.getByRole('button', { name: 'Apex test level' }).or(page.getByRole('combobox', { name: 'Apex test level' })).click();
  await page.getByRole('option', { name: /Run specified tests/ }).click();
  await page.getByPlaceholder('AccountServiceTest, QuoteServiceTest').fill('AccountServiceTest');
  await page.getByRole('button', { name: 'Run tests' }).click();

  await expect(page.getByText('3 passed · 0 failed · 0 skipped · 84% coverage')).toBeVisible();
  const [run] = await app.callsTo('apex run test');
  expect(run.args).toEqual(expect.arrayContaining(['--tests', 'AccountServiceTest', '--code-coverage']));
});

const running = { Status: 'Processing', ClassesEnqueued: 20, ClassesCompleted: 5, MethodsEnqueued: 100, MethodsCompleted: 30, MethodsFailed: 4 };
const control = (app: App, value: object) => writeFile(path.join(app.home, 'control.json'), JSON.stringify(value));

test('a run already going in the org is shown, and its progress follows', async ({ page, app }) => {
  await control(app, { testRun: running });
  await open(page, app, 'tests');
  const runs = page.getByRole('region', { name: 'Test runs in this org' });
  await expect(runs.getByText('Grace Hopper')).toBeVisible();
  await expect(runs.getByText('Processing')).toBeVisible();
  await expect(runs.getByText('5 / 20 classes')).toBeVisible();
  await expect(runs.getByText('26 passed · 4 failed · 70 remaining')).toBeVisible();
  await expect(page.getByText('A test run is already going in this org')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run tests' })).toBeEnabled();

  await control(app, { testRun: { ...running, Status: 'Completed', ClassesCompleted: 20, MethodsCompleted: 100, EndTime: '2026-06-01T10:05:00.000+0000' } });
  await expect(runs.getByText('Completed')).toBeVisible();
  // A finished run must not carry the look of one still waiting.
  await expect(runs.locator('.badge', { hasText: 'Completed' })).toHaveClass(/badge-success/);
  await expect(runs.getByText('96 passed · 4 failed')).toBeVisible();
  await expect(page.getByText('A test run is already going in this org')).toBeHidden();
});

test('with no runs the panel says so', async ({ page, app }) => {
  await open(page, app, 'tests');
  await expect(page.getByText('No test runs recorded in this org.')).toBeVisible();
});

test('a run list that cannot be read says why and leaves running tests possible', async ({ page, app }) => {
  await control(app, { testRunsFail: true });
  await open(page, app, 'tests');
  await expect(page.getByRole('region', { name: 'Test runs in this org' }).getByRole('alert')).toContainText('not supported');
  await expect(page.getByRole('button', { name: 'Run tests' })).toBeEnabled();
});

test('checking on runs is not recorded as an operation', async ({ page, app }) => {
  await open(page, app, 'tests');
  await expect(page.getByText('No test runs recorded in this org.')).toBeVisible();
  const { activities } = await (await fetch(`${app.url}/api/activities`)).json().then((body) => (Array.isArray(body) ? { activities: body } : body));
  expect(activities.map((entry: { operation: string }) => entry.operation)).not.toContain('/api/tests/runs');
});
