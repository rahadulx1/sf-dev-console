import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, expect, open, type App } from './app';
import type { Page } from '@playwright/test';

async function chooseOrg(page: Page, index: number, org: string) {
  const name = 'Choose an authorized org';
  await page.getByRole('button', { name }).or(page.getByRole('combobox', { name })).nth(index).click();
  await page.getByRole('option', { name: new RegExp(`^${org}`) }).click();
  // A closing list can still hold the same option names when the next one opens.
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

async function compare(page: Page, app: App) {
  await open(page, app, 'orgDeploy');
  await chooseOrg(page, 0, 'dev');
  await chooseOrg(page, 1, 'uat');
  await page.getByRole('button', { name: 'Continue to metadata' }).click();
  await page.getByRole('button', { name: 'ApexClass', exact: true }).click();
  await page.getByRole('button', { name: 'Select entire type' }).click();
  await page.getByRole('button', { name: 'Compare with target' }).click();
  await expect(page.getByRole('row', { name: /AccountService/ })).toContainText('Changed');
}

const realDeploys = async (app: App) =>
  (await app.callsTo('project deploy start')).filter((call) => !call.args!.includes('--dry-run'));

test('compare two orgs, review a diff, validate', async ({ page, app }) => {
  await compare(page, app);
  await expect(page.getByRole('row', { name: /NewHelper/ })).toContainText('New');
  await expect(page.getByRole('row', { name: /LegacyHelper/ })).toContainText('Target only');
  await expect(page.getByRole('checkbox', { name: 'Delete LegacyHelper from target' })).not.toBeChecked();

  await page.getByRole('row', { name: /AccountService/ }).click();
  await expect(page.getByRole('main')).toContainText(/origin\s*=\s*'source'/);
  await expect(page.getByRole('main')).toContainText(/origin\s*=\s*'target'/);

  await page.getByRole('button', { name: 'Deployment settings' }).click();
  await page.getByRole('button', { name: 'Run preview' }).click();
  await expect(page.getByText('"deletionCount": 0')).toBeVisible();
  await page.getByRole('button', { name: 'Run validation' }).click();
  await expect(page.getByText('Validation submitted')).toBeVisible();

  expect((await app.callsTo('project deploy validate')).length).toBe(1);
  expect(await realDeploys(app)).toHaveLength(0);
});

test('deploy needs confirmation and runs once', async ({ page, app }) => {
  await compare(page, app);
  await page.getByRole('button', { name: 'Deployment settings' }).click();

  // Validation is the default: a real deployment is a separate, explicit choice.
  await expect(page.getByRole('button', { name: 'Deploy metadata' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Deploy for real' }).click();
  await expect(page.getByText('Deploy to uat')).toBeVisible();
  expect(await app.callsTo('project deploy start')).toHaveLength(0);

  await app.delay({ 'project deploy start': 800 });
  await page.getByRole('button', { name: 'Deploy metadata' }).dblclick();
  await expect(page.getByText('Deployment started')).toBeVisible();
  expect(await realDeploys(app)).toHaveLength(1);
  await expect(page.getByText('succeeded', { exact: true }).first()).toBeVisible({ timeout: 15_000 });
});

test('quick deploy of a validation to production needs confirmation', async ({ page, app }) => {
  await compare(page, app);
  await page.getByRole('button', { name: 'Deployment settings' }).click();
  await page.getByRole('button', { name: 'Run validation' }).click();

  const quick = page.getByRole('button', { name: 'Quick deploy', exact: true });
  await quick.click({ timeout: 15_000 });
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox')).toHaveCount(0);
  expect(await app.callsTo('project deploy quick')).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Quick deploy' }).click();
  await expect(page.getByText('Quick deploy started')).toBeVisible();
  expect(await app.callsTo('project deploy quick')).toHaveLength(1);
});

test('the diff editor is downloaded only once there is a diff to show', async ({ page, app }) => {
  const monaco: string[] = [];
  page.on('request', (request) => /monaco|editor\.worker/i.test(request.url()) && monaco.push(request.url()));
  await open(page, app, 'orgDeploy');
  await expect(page.getByRole('button', { name: 'Continue to metadata' })).toBeVisible();
  expect(monaco).toEqual([]);

  await compare(page, app);
  await expect(page.locator('.monaco-diff-editor')).toBeVisible();
  expect(monaco.length).toBeGreaterThan(0);
});

test('changing the target org discards the comparison made against the old one', async ({ page, app }) => {
  await writeFile(path.join(app.home, 'control.json'), '{"thirdOrg":true}');
  await compare(page, app);
  const settings = page.getByRole('button', { name: '4 · Settings' });
  await expect(settings).toBeEnabled();
  await page.getByRole('button', { name: '1 · Orgs' }).click();
  await page.getByRole('combobox', { name: 'Choose an authorized org' }).nth(1).click();
  await page.getByRole('option', { name: /^qa/ }).click();
  await expect(settings).toBeDisabled();
});

test('a preview that arrives after the selection changed is not shown', async ({ page, app }) => {
  await compare(page, app);
  await page.route('**/api/org-deploy/preview', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.getByRole('button', { name: 'Deployment settings' }).click();
  await page.getByRole('button', { name: 'Run preview' }).click();
  await page.getByRole('button', { name: 'Back to review' }).click();
  await page.getByRole('checkbox', { name: 'Select NewHelper' }).uncheck();
  await page.waitForResponse('**/api/org-deploy/preview');
  await page.getByRole('button', { name: 'Deployment settings' }).click();

  await expect(page.getByRole('button', { name: 'Run preview' })).toBeEnabled();
  await expect(page.getByText('"deletionCount"')).toHaveCount(0);
});

async function compareCard(page: Page, app: App) {
  await open(page, app, 'orgDeploy');
  await chooseOrg(page, 0, 'dev');
  await chooseOrg(page, 1, 'uat');
  await page.getByRole('button', { name: 'Continue to metadata' }).click();
  await page.getByRole('button', { name: 'LightningComponentBundle', exact: true }).click();
  await page.getByRole('checkbox', { name: 'accountCard' }).check();
  await page.getByRole('button', { name: 'Compare with target' }).click();
  await expect(page.getByRole('row', { name: /accountCard/ })).toContainText('New');
}

const toSettings = (page: Page) => page.getByRole('button', { name: 'Deployment settings' }).click();
const deploys = async (app: App) => [...(await app.callsTo('project deploy validate')), ...(await app.callsTo('project deploy start'))];

test('asks for missing dependencies and deploys them together', async ({ page, app }) => {
  await compareCard(page, app);
  await toSettings(page);
  await expect(page.getByText('Missing or different in uat (2)')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'ApexClass AccountHelper' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'CustomField Account.Tier__c' })).toBeChecked();
  await expect(page.getByText('needed by LightningComponentBundle accountCard').first()).toBeVisible();

  await page.getByRole('button', { name: 'Add and continue' }).click();
  await expect(page.getByText('No missing or different dependencies found')).toBeVisible();
  await page.getByRole('button', { name: 'Run preview' }).click();
  await expect(page.locator('pre')).toContainText('<members>Account.Tier__c</members>');
  await expect(page.locator('pre')).toContainText('<members>AccountHelper</members>');
  await expect(page.locator('pre')).toContainText('<members>accountCard</members>');
  expect(await deploys(app)).toHaveLength(0);

  await page.getByRole('button', { name: 'Run validation' }).click();
  await expect(page.getByText('Validation submitted')).toBeVisible();
  expect(await deploys(app)).toHaveLength(1);
});

test('a dependency that differs starts unticked', async ({ page, app }) => {
  await writeFile(path.join(app.home, 'control.json'), '{"dependencyDiffers":true}');
  await compareCard(page, app);
  await toSettings(page);
  await expect(page.getByRole('checkbox', { name: 'ApexClass AccountHelper' })).not.toBeChecked();
  await expect(page.getByText('Different', { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'CustomField Account.Tier__c' })).toBeChecked();
});

test('says when the dependency check could not run', async ({ page, app }) => {
  await writeFile(path.join(app.home, 'control.json'), '{"dependencyQueryFails":true}');
  await compareCard(page, app);
  await toSettings(page);
  await expect(page.getByText(/The dependency check did not run/)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'ApexClass AccountHelper' })).toBeChecked();
  await expect(page.getByText('No missing or different dependencies found')).toHaveCount(0);
});

test('a dependency list made for an earlier selection is not shown', async ({ page, app }) => {
  await compareCard(page, app);
  let delayed = false;
  await page.route('**/api/org-deploy/*/dependencies', async (route) => {
    if (delayed) return route.continue();
    delayed = true;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue().catch(() => {});
  });
  await toSettings(page);
  await page.getByRole('button', { name: 'Back to review' }).click();
  await page.getByRole('checkbox', { name: 'Select accountCard' }).uncheck();
  await page.getByRole('checkbox', { name: 'Select AccountService' }).check().catch(() => {});
  await page.getByRole('checkbox', { name: 'Select NewHelper' }).check();
  await toSettings(page);
  await page.waitForTimeout(2000);
  await expect(page.getByText('No missing or different dependencies found')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /AccountHelper/ })).toHaveCount(0);
});

test('a failed validation offers the component it names', async ({ page, app }) => {
  await writeFile(path.join(app.home, 'control.json'), '{"validationFails":true}');
  await compareCard(page, app);
  await toSettings(page);
  await page.getByRole('button', { name: 'Run validation' }).click();
  await page.getByRole('button', { name: 'Add AccountHelper and review' }).click({ timeout: 15_000 });

  await expect(page.getByText('Added to the deployment')).toBeVisible();
  await page.getByRole('button', { name: 'Run preview' }).click();
  await expect(page.locator('pre')).toContainText('<members>AccountHelper</members>');
  // Adding is all it does: submitting again is the user's decision.
  expect(await deploys(app)).toHaveLength(1);
});

test('adding a field leaves profiles for the user to tick', async ({ page, app }) => {
  await compareCard(page, app);
  await toSettings(page);
  await page.getByRole('button', { name: 'Add and continue' }).click();
  await expect(page.getByText('Added to the deployment')).toBeVisible();
  await page.getByRole('button', { name: 'Run preview' }).click();
  await expect(page.locator('pre')).toContainText('<members>Account.Tier__c</members>');
  await expect(page.locator('pre')).not.toContainText('Profile');
  await page.getByRole('button', { name: 'Back to review' }).click();
  await expect(page.getByRole('checkbox', { name: 'Select Admin' })).not.toBeChecked();
});

test('nothing can be added while a validation is being submitted', async ({ page, app }) => {
  await writeFile(path.join(app.home, 'control.json'), '{"delay":{"project deploy validate":2500}}');
  await compareCard(page, app);
  await toSettings(page);
  await expect(page.getByRole('button', { name: 'Add and continue' })).toBeEnabled();
  await page.getByRole('button', { name: 'Run validation' }).click();
  await expect(page.getByRole('button', { name: 'Add and continue' })).toBeDisabled();
});

test('a slow dependency check can be skipped', async ({ page, app }) => {
  await writeFile(path.join(app.home, 'control.json'), '{"delay":{"dev:data query":8000}}');
  await compareCard(page, app);
  await toSettings(page);
  await page.getByRole('button', { name: 'Continue without checking' }).click();
  await expect(page.getByText('Dependencies were not checked')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run validation' })).toBeEnabled();
});
