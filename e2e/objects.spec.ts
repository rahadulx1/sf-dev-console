import { test, expect, open } from './app';

test('describes an object and counts the ticked ones', async ({ page, app }) => {
  await open(page, app, 'objects');
  await page.getByPlaceholder('Search objects…').fill('Acc');
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await expect(page).toHaveURL(/#\/objects\/Account$/);
  await expect(page.getByRole('cell', { name: /Employees/ })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('checkbox', { name: 'Select Account for counting' }).check();
  await page.getByRole('button', { name: /Count selected records \(1\/25\)/ }).click();
  await expect(page.getByRole('main').getByText('7', { exact: true })).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('salesforce-record-counts.csv');
});
