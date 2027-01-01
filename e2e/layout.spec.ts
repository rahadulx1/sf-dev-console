import type { Locator } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, expect, open, goTo, type App } from './app';

const header = '#page-header';

/** How many pixels of an element's text are cut off. */
const hidden = (target: Locator) => target.evaluate((element) => element.scrollWidth - element.clientWidth);
const useOrgName = (app: App, name: string) => writeFile(path.join(app.home, 'control.json'), JSON.stringify({ longName: name }));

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

test('a long org name is shown whole while the top bar has room', async ({ page, app }) => {
  const name = 'christopher.montgomery@fsldemo.example.com';
  await useOrgName(app, name);
  await open(page, app);
  const bar = page.locator('header').first();
  const picked = bar.locator('b', { hasText: name });
  await expect(picked).toBeVisible();
  expect(await hidden(picked)).toBeLessThanOrEqual(0);
  // The picker already names this org, so the name is not repeated beside the avatar.
  await expect(bar.getByText(name, { exact: true })).toHaveCount(1);
});

test('an org name too long for the bar is shortened instead of pushing the bar wider', async ({ page, app }) => {
  await useOrgName(app, `${'very-long-name-'.repeat(8)}@example.com`);
  for (const width of [1920, 1100, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await open(page, app);
    const bar = page.locator('header').first();
    await expect(bar.locator('b')).toBeVisible();
    expect(await hidden(bar)).toBeLessThanOrEqual(0);
    await expect(bar.getByRole('button', { name: /theme/ })).toBeInViewport({ ratio: 1 });
  }
});

test('a table value is cut only when it is wider than the table', async ({ page, app }) => {
  await open(page, app, 'logs');
  const cell = page.locator('.data-grid tbody td').nth(1);
  await expect(cell).toBeVisible();
  await cell.evaluate((element) => (element.textContent = 'Account '.repeat(12)));
  expect(await hidden(cell)).toBeLessThanOrEqual(0);

  await cell.evaluate((element) => (element.textContent = 'Account '.repeat(400)));
  const table = page.locator('.grid-scroll');
  expect(await cell.evaluate((element) => element.clientWidth)).toBeLessThanOrEqual(await table.evaluate((element) => element.clientWidth));
});

test('an aliased org also shows its username beside the avatar', async ({ page, app }) => {
  await open(page, app);
  await expect(page.locator('header').first().getByText('dev@example.com', { exact: true })).toBeVisible();
});

test('a narrow window drops the shortcut hint before cutting the org name', async ({ page, app }) => {
  const name = 'someone@fsldemo.com';
  await useOrgName(app, name);
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, app);
  const picked = page.locator('header').first().locator('b', { hasText: name });
  await expect(picked).toBeVisible();
  expect(await hidden(picked)).toBeLessThanOrEqual(0);
});
