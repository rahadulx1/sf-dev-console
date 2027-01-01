import { test, expect, open } from './app';

test('shows connection details', async ({ page, app }) => {
  await open(page, app, 'org');
  await expect(page.getByRole('main').getByText('https://dev.example.invalid')).toBeVisible();
  await expect(page.getByRole('main').getByText('00D000000000001AAA')).toBeVisible();
});
