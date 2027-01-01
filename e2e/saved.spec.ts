import { test, expect, open, goTo } from './app';

test('saves, reloads and deletes a selection', async ({ page, app }) => {
  await open(page, app, 'saved');
  await expect(page.getByText('No saved selections')).toBeVisible();
  await page.getByRole('button', { name: 'Choose metadata components' }).click();
  await page.getByRole('button', { name: /^Apex 3 metadata types/ }).click();
  await goTo(page, 'saved');

  await page.getByPlaceholder(/Selection name/).fill('Apex module');
  await page.getByRole('button', { name: /Save current selection \(3\)/ }).click();
  await expect(page.getByRole('main').getByText('Apex module')).toBeVisible();

  await page.getByRole('button', { name: 'Load' }).click();
  await expect(page.getByText('Selection loaded')).toBeVisible();

  await page.getByRole('button', { name: 'Delete selection' }).click();
  await expect(page.getByText('No saved selections')).toBeVisible();
});
