import { test, expect, open, goTo } from './app';

test('tracks a retrieval through to its ZIP download', async ({ page, app }) => {
  await open(page, app, 'history');
  await expect(page.getByText('No retrievals yet')).toBeVisible();

  await goTo(page, 'metadata');
  await page.getByRole('button', { name: /^Apex 3 metadata types/ }).click();
  await page.getByRole('button', { name: 'Retrieve metadata' }).click();
  await goTo(page, 'history');

  await expect(page.getByRole('cell', { name: 'dev', exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download ZIP' }).click();
  expect((await download).suggestedFilename()).toBe('dev-metadata.zip');
});
