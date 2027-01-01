import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, expect, open, switchOrg } from './app';

// The frame around the pages: these hold whatever a page shows inside it.

test('a bare address and an unknown one both show the overview', async ({ page, app }) => {
  await open(page, app);
  await expect(page).toHaveTitle('Overview · SF Dev Console');
  await page.goto(`${app.url}/#/nonsense/here`);
  await expect(page).toHaveTitle('Overview · SF Dev Console');
  await expect(page.getByRole('main')).not.toBeEmpty();
});

test('a bookmarked address keeps its page', async ({ page, app }) => {
  await open(page, app, 'objects/Account');
  await expect(page).toHaveTitle('Objects · SF Dev Console');
  await expect(page).toHaveURL(/#\/objects\/Account$/);
});

test('the command palette opens with the keyboard and moves between pages', async ({ page, app }) => {
  await open(page, app);
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('dialog').getByRole('textbox').fill('org limits');
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle('Org limits · SF Dev Console');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the org and theme choices survive a reload', async ({ page, app }) => {
  await open(page, app, 'limits');
  await switchOrg(page, 'uat');
  await expect(page.getByTitle('uat@example.com', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByTitle('uat@example.com', { exact: true }).first()).toBeVisible();
});

test('the setup screen shows without an org and goes away once one exists', async ({ page, app }) => {
  test.setTimeout(90_000);
  const control = path.join(app.home, 'control.json');
  await writeFile(control, JSON.stringify({ noOrgs: true }));
  await page.goto(app.url);
  await expect(page.getByText('No local orgs found')).toBeVisible();
  await writeFile(control, '{}');
  // The server keeps the org list for 15 seconds before asking the CLI again.
  await expect(async () => {
    const recheck = page.getByRole('button', { name: 'Re-check' });
    if (await recheck.isVisible()) await recheck.click();
    await expect(page).toHaveTitle('Overview · SF Dev Console', { timeout: 2000 });
  }).toPass({ timeout: 60_000 });
});

test('the navigation drawer can be searched and walked from the keyboard', async ({ page, app }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await open(page, app, 'limits');
  await page.getByRole('button', { name: 'Open application navigation' }).click();
  const search = page.getByRole('textbox', { name: 'Filter navigation destinations' });
  const drawer = page.getByRole('dialog', { name: 'Application navigation' });
  // Focus moves into the drawer once it has finished sliding in.
  await expect.poll(() => drawer.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('/');
  await expect(search).toBeFocused();

  const first = drawer.getByRole('navigation').getByRole('button', { name: /^Overview/ }).or(drawer.getByRole('link', { name: /^Overview/ }));
  await first.focus();
  await page.keyboard.press('ArrowDown');
  await expect(drawer.locator(':focus')).toContainText('Code editor');
});

test('the frame says the org is connected', async ({ page, app }) => {
  await open(page, app, 'limits');
  await expect(page.getByText('Connected', { exact: true }).first()).toBeVisible();
});

test('a page that cannot be downloaded says so instead of staying blank', async ({ page, app }) => {
  await page.route(/\/assets\/LimitsPage-.*\.js$/, (route) => route.abort());
  await page.goto(`${app.url}/#/limits`);
  await expect(page.getByText('This page could not be displayed')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reload the application' })).toBeVisible();
});

test('a failed button press is reported without replacing the page', async ({ page, app }) => {
  await page.addInitScript(() => {
    const state = { status: 'idle', currentVersion: '0.1.0' };
    (window as any).desktopUpdater = {
      getState: async () => state,
      check: () => Promise.reject(new Error('Update server unreachable')),
      download: async () => state,
      install: async () => state,
      onState: () => () => {},
    };
  });
  await open(page, app, 'overview');
  await page.getByRole('button', { name: /Check for updates/ }).click();
  await expect(page.getByText('Update server unreachable')).toBeVisible();
  await expect(page.getByRole('button', { name: /Check for updates/ })).toBeVisible();
});
