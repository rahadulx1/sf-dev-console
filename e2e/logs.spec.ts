import { test, expect, open } from './app';

test('lists debug logs and opens one', async ({ page, app }) => {
  await open(page, app, 'logs');
  await expect(page.getByRole('cell', { name: 'Ada Admin' })).toBeVisible();

  await page.getByRole('button', { name: 'View' }).click();
  await expect(page.getByRole('dialog')).toContainText('hello from the log');
});
