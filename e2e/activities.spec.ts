import { test, expect, open, goTo } from './app';

test('records what this device did, in plain words', async ({ page, app }) => {
  await open(page, app, 'limits');
  await expect(page.getByText('DailyApiRequests')).toBeVisible();

  await goTo(page, 'activities');
  await expect(page.getByText('Org limits read')).toBeVisible();
});

test('pages through a long history', async ({ page, app }) => {
  for (let i = 0; i < 30; i++) await fetch(`${app.url}/api/orgs`);
  await open(page, app, 'activities');
  await expect(page.getByText(/^1–25 of \d+$/)).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByText(/^26–\d+ of \d+$/)).toBeVisible();
});
