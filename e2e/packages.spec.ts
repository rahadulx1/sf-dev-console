import { test, expect, open } from './app';

test('lists installed packages, filters them and refreshes', async ({ page, app }) => {
  await open(page, app, 'packages');
  await expect(page.getByRole('cell', { name: 'Dev Billing Package' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'acme' })).toBeVisible();

  await page.getByPlaceholder('Filter packages…').fill('zzzz');
  await expect(page.getByText('No matching packages')).toBeVisible();

  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
});
