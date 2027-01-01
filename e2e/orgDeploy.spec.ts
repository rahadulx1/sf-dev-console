import { test, expect, open, type App } from './app';
import type { Page } from '@playwright/test';

async function chooseOrg(page: Page, index: number, org: string) {
  const name = 'Choose an authorized org';
  await page.getByRole('button', { name }).or(page.getByRole('combobox', { name })).nth(index).click();
  await page.getByRole('option', { name: new RegExp(`^${org}`) }).click();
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
