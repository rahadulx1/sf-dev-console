import { test, expect, open } from './app';

test('lists limits with their use, and filters them', async ({ page, app }) => {
  await open(page, app, 'limits');
  await expect(page.getByText('DailyApiRequests')).toBeVisible();
  await expect(page.getByText('14,000 remaining of 15,000')).toBeVisible();

  await page.getByPlaceholder('Filter limits…').fill('zzzz');
  await expect(page.getByText('No matching limits')).toBeVisible();
});
