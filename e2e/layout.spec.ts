import { test, expect, open, goTo } from './app';

const header = '#page-header';

test('the sidebar collapses to icons and stays that way', async ({ page, app }) => {
  await open(page, app);
  await page.getByRole('button', { name: 'Collapse navigation' }).click();
  await expect(page.getByRole('link', { name: 'Installed packages' })).toBeVisible();
  await expect(page.getByText('Development tools')).toBeHidden();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Expand navigation' })).toBeVisible();
  await page.getByRole('link', { name: 'Installed packages' }).click();
  await expect(page).toHaveURL(/#\/packages$/);
});

test('"/" opens the command palette', async ({ page, app }) => {
  await open(page, app);
  await expect(page.getByRole('heading', { name: 'dev', level: 1 })).toBeVisible();
  await page.keyboard.press('/');
  await expect(page.getByRole('dialog').getByRole('textbox')).toBeFocused();
});

test('a list page has one heading, with its actions beside it', async ({ page, app }) => {
  await open(page, app, 'packages');
  await expect(page.getByRole('cell', { name: 'Dev Billing Package' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Installed packages' })).toHaveCount(1);
  await expect(page.locator(header).getByRole('button', { name: 'Refresh' })).toBeVisible();

  // The actions of one page do not linger on the next.
  await goTo(page, 'capabilities');
  await expect(page.locator(header).getByRole('button', { name: 'Refresh' })).toHaveCount(0);
});

test('history is a sortable table with worded statuses', async ({ page, app }) => {
  await open(page, app, 'metadata');
  await page.getByRole('button', { name: /^Apex 3 metadata types/ }).click();
  await page.getByRole('button', { name: 'Retrieve metadata' }).click();
  await goTo(page, 'history');
  await expect(page.getByRole('columnheader', { name: 'Started' })).toHaveAttribute('aria-sort', /none|ascending|descending/);
  await expect(page.getByRole('cell', { name: 'Succeeded' })).toBeVisible();
});

test('the org pair says which side changes', async ({ page, app }) => {
  await open(page, app, 'orgDeploy');
  await expect(page.getByText('Source (read only)')).toBeVisible();
  await expect(page.getByText('Target (would change on deployment)')).toBeVisible();
});

test('nothing runs off the side of a narrow window', async ({ page, app }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, app);
  await expect(page.getByRole('heading', { name: 'dev', level: 1 })).toBeVisible();
  const bar = page.locator('header').first();
  expect(await bar.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
});

test('the main action of a tool page sits beside its title', async ({ page, app }) => {
  await open(page, app, 'apex');
  await expect(page.locator(header).getByRole('button', { name: 'Execute' })).toBeVisible();
  await goTo(page, 'tests');
  await expect(page.locator(header).getByRole('button', { name: 'Run tests' })).toBeVisible();
});
