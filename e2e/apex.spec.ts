import { test, expect, open, goTo } from './app';

test('runs anonymous Apex once and keeps the draft', async ({ page, app }) => {
  await open(page, app, 'apex');
  await page.getByRole('textbox', { name: 'Anonymous Apex' }).fill("System.debug('hi');");
  await app.delay({ 'apex run': 800 });
  await page.getByRole('button', { name: 'Execute' }).dblclick();

  await expect(page.getByText(/ran against dev/)).toBeVisible();
  const runs = await app.callsTo('apex run');
  expect(runs).toHaveLength(1);
  expect((await app.calls()).some((call) => call.stdin === "System.debug('hi');")).toBe(true);

  await goTo(page, 'overview');
  await goTo(page, 'apex');
  await expect(page.getByRole('textbox', { name: 'Anonymous Apex' })).toHaveValue("System.debug('hi');");
});
