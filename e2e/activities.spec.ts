import { test, expect, open, goTo } from './app';

test('records what this device did, in plain words', async ({ page, app }) => {
  await open(page, app, 'limits');
  await expect(page.getByText('DailyApiRequests')).toBeVisible();

  await goTo(page, 'activities');
  await expect(page.getByText('Org limits read')).toBeVisible();
});
