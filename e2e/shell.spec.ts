import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, expect, open, goTo, switchOrg } from './app';

test('a bare address and an unknown one both land on the overview', async ({ page, app }) => {
  await page.goto(app.url);
  await expect(page).toHaveURL(/#\/overview$/);
  await expect(page.getByRole('heading', { name: 'dev', level: 1 })).toBeVisible();

  await goTo(page, 'no-such-page');
  await expect(page.getByRole('heading', { name: 'dev', level: 1 })).toBeVisible();
});

test('a bookmarked address opens its page, with the object it names', async ({ page, app }) => {
  await open(page, app, 'objects/Account');
  await expect(page.getByRole('cell', { name: /Employees/ })).toBeVisible();
  await expect(page).toHaveTitle('Objects · SF Dev Console');
});

test('the setup screen appears without an org and goes away once one exists', async ({ page, app }) => {
  test.setTimeout(90_000);
  await writeFile(path.join(app.home, 'control.json'), JSON.stringify({ noOrgs: true }));
  await page.goto(app.url);
  await expect(page.getByRole('heading', { name: /Your Salesforce workflow/ })).toBeVisible();
  await expect(page.getByText('No local orgs found')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Authorize an org' })).toBeEnabled();

  await writeFile(path.join(app.home, 'control.json'), '{}');
  // The server keeps the org list for 15 seconds before asking the CLI again. Once one is
  // found, the app goes straight in.
  await expect(async () => {
    const recheck = page.getByRole('button', { name: 'Re-check' });
    if (await recheck.isVisible()) await recheck.click();
    await expect(page.getByRole('heading', { name: 'dev', level: 1 })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 60_000 });
});

test('the navigation and command palette reach other pages', async ({ page, app }) => {
  await open(page, app);

  // A drawer behind a menu button, or a sidebar that is always there.
  const menu = page.getByRole('button', { name: 'Open application navigation' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('textbox', { name: 'Filter navigation destinations' }).fill('packages');
  const navigation = page.getByRole('navigation', { name: 'Workspaces' });
  await navigation
    .getByRole('button', { name: /Installed packages/ })
    .or(navigation.getByRole('link', { name: /Installed packages/ }))
    .click();
  await expect(page).toHaveURL(/#\/packages$/);
  await expect(page.getByRole('cell', { name: 'Dev Billing Package' })).toBeVisible();

  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('dialog').getByRole('textbox').fill('Org limits');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/limits$/);
});

test('leaving a page cancels the command', async ({ page, app }) => {
  await app.delay({ 'limits api display': 15_000 });
  await open(page, app, 'limits');
  await expect.poll(async () => (await app.callsTo('limits api display')).length).toBe(1);

  await goTo(page, 'capabilities');

  await expect
    .poll(async () => (await app.calls()).some((call) => call.command === 'limits api display' && call.event === 'killed'))
    .toBe(true);
});

test('switching org shows no old data', async ({ page, app }) => {
  await open(page, app, 'packages');
  await expect(page.getByRole('cell', { name: 'Dev Billing Package' })).toBeVisible();

  await app.delay({ 'uat:package installed list': 1500 });
  await switchOrg(page, 'uat');

  await expect(page.getByText('Dev Billing Package')).toHaveCount(0);
  await expect(page.getByRole('cell', { name: 'Uat Shipping Package' })).toBeVisible();
});

test('a late answer from the previous org is ignored', async ({ page, app }) => {
  await app.delay({ 'dev:limits api display': 3000 });
  await open(page, app, 'limits');
  await expect.poll(async () => (await app.callsTo('limits api display')).length).toBe(1);

  await switchOrg(page, 'uat');
  await expect(page.getByText('DailyAsyncApexExecutions')).toBeVisible();
  await page.waitForTimeout(3500);
  await expect(page.getByText('DailyApiRequests')).toHaveCount(0);
});

test('reload keeps page, theme, org and selections', async ({ page, app }) => {
  await open(page, app, 'metadata');
  await page.getByRole('button', { name: /^Apex 3 metadata types/ }).click();
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
  await switchOrg(page, 'uat');
  await expect(page.getByTitle('uat@example.com', { exact: true })).toBeVisible();

  await page.reload();

  await expect(page).toHaveURL(/#\/metadata$/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByTitle('uat@example.com', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove ApexTrigger' })).toBeVisible();
});

test('values saved by an earlier version are still read', async ({ page, app }) => {
  await page.addInitScript(() => {
    localStorage.setItem('sf-theme', 'light');
    localStorage.setItem('sf-org', 'uat');
    localStorage.setItem('sf-selections', JSON.stringify([{ type: 'ApexClass', members: ['AccountService'] }]));
  });
  await open(page, app, 'metadata');

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.getByTitle('uat@example.com', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove ApexClass' })).toBeVisible();
});

test('a running retrieval shows in the job strip', async ({ page, app }) => {
  await app.delay({ 'project retrieve start': 8000 });
  await open(page, app, 'metadata');
  await page.getByRole('button', { name: /^Apex 3 metadata types/ }).click();
  await page.getByRole('button', { name: 'Retrieve metadata' }).click();

  await goTo(page, 'capabilities');
  await expect(page.getByRole('button', { name: /Retrieve dev/ })).toBeVisible();
});
