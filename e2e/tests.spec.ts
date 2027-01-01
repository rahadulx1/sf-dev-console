import { test, expect, open } from './app';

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
