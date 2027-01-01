import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, expect, open, switchOrg, type App } from './app';
import type { Page } from '@playwright/test';

async function project(app: App) {
  const dir = path.join(app.home, 'project');
  await mkdir(path.join(dir, 'force-app'), { recursive: true });
  await writeFile(path.join(dir, 'sfdx-project.json'), '{"packageDirectories":[{"path":"force-app","default":true}]}');
  return dir;
}

async function openWorkbench(page: Page, app: App) {
  await open(page, app, 'deploy');
  await page.getByLabel('Salesforce project path').fill(await project(app));
}

test('validation never starts a deployment', async ({ page, app }) => {
  await openWorkbench(page, app);
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.getByText('"toDeploy"')).toBeVisible();
  await page.getByRole('button', { name: 'Validate only' }).click();
  await expect(page.getByText('Validation submitted')).toBeVisible();

  expect(await app.callsTo('project deploy validate')).toHaveLength(1);
  expect(await app.callsTo('project deploy start')).toHaveLength(0);
});

test('a double click deploys once, and the job can be checked and cancelled', async ({ page, app }) => {
  await openWorkbench(page, app);
  await app.delay({ 'project deploy start': 800 });
  await page.getByRole('button', { name: 'Deploy metadata' }).dblclick();
  await expect(page.getByText('Deployment started')).toBeVisible();
  expect(await app.callsTo('project deploy start')).toHaveLength(1);

  await page.getByRole('button', { name: 'Check status' }).click();
  await expect(page.getByText('"Succeeded"')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel deployment' }).click();
  await expect(page.getByText('Cancellation requested')).toBeVisible();
});

test('switching org drops the job ID of the org being left', async ({ page, app }) => {
  test.skip(process.env.E2E_APP !== 'next', 'Vue app only');
  await openWorkbench(page, app);
  await page.getByRole('button', { name: 'Validate only' }).click();
  await expect(page.getByLabel('Deployment job ID')).toHaveValue('0Af000000000001AAA');
  await switchOrg(page, 'uat');
  await expect(page.getByLabel('Deployment job ID')).toHaveValue('');
});
