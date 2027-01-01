import { test, expect, open, switchOrg } from './app';
import type { Page } from '@playwright/test';

async function openClass(page: Page, name: string) {
  await page.getByRole('button', { name, exact: true }).click();
  await page.getByRole('button', { name: `AP ${name}.cls` }).or(page.getByRole('button', { name: `${name}.cls`, exact: true })).first().click();
}

const source = (page: Page) => page.getByRole('main').getByRole('textbox').last();

test('opens source, keeps unsaved changes across tabs, and saves once', async ({ page, app }) => {
  await open(page, app, 'editor');
  await page.getByRole('button', { name: /Apex Classes/ }).click();
  await openClass(page, 'AccountService');
  await expect(source(page)).toContainText("String origin = 'source';");

  await source(page).click();
  await page.keyboard.press('ControlOrMeta+ArrowDown');
  await page.keyboard.press('Control+End');
  await page.keyboard.type('// unsaved note');

  await openClass(page, 'NewHelper');
  await expect(source(page)).toContainText('Integer value = 1;');
  await page.getByRole('button', { name: /AccountService\.cls/ }).first().click();
  await expect(source(page)).toContainText('// unsaved note');

  await page.getByRole('button', { name: 'Save & deploy' }).click();
  await expect(page.getByText('AccountService.cls deployed successfully.')).toBeVisible();
  const deploys = await app.callsTo('project deploy start');
  expect(deploys).toHaveLength(1);
  expect(deploys[0].args).toContain('--metadata-dir');
});

test('deleting a component needs its typed confirmation', async ({ page, app }) => {
  await open(page, app, 'editor');
  await page.getByRole('button', { name: /Apex Classes/ }).click();
  await page.getByRole('button', { name: 'Delete AccountService' }).click({ force: true });

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Delete', exact: true })).toBeDisabled();
  expect(await app.callsTo('project deploy start')).toHaveLength(0);
  await dialog.getByRole('textbox').fill('DELETE AccountService');
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();

  await expect(page.getByText('Deleted successfully.')).toBeVisible();
  expect(await app.callsTo('project deploy start')).toHaveLength(1);
});

test('switching org does not lose unsaved changes silently', async ({ page, app }) => {
  await open(page, app, 'editor');
  await page.getByRole('button', { name: /Apex Classes/ }).click();
  await openClass(page, 'AccountService');
  await expect(source(page)).toContainText("String origin = 'source';");
  await source(page).click();
  await page.keyboard.type('// draft ');

  await switchOrg(page, 'uat');

  await expect(source(page)).toContainText('// draft');
});
