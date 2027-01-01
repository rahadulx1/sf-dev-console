import { test, expect, open, switchOrg } from './app';

test('runs a query, then copies and downloads the rows', async ({ page, app, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, app, 'query');
  await page.getByRole('button', { name: 'Run query' }).click();
  await expect(page.getByRole('cell', { name: 'DevOnly Account One' })).toBeVisible();

  await page.getByRole('button', { name: 'Copy all' }).click();
  await expect(page.getByText('Copied for Excel')).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied.split('\n')[0]).toBe('Id\tName');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV' }).click();
  expect((await download).suggestedFilename()).toBe('salesforce-query.csv');
});

test('completes object names and expands fields with Tab', async ({ page, app }) => {
  await open(page, app, 'query');
  const editor = page.getByRole('textbox', { name: 'SOQL query' });

  // Suggestions come from the object list, so retype until it has arrived.
  await expect(async () => {
    await editor.fill('');
    await editor.fill('SELECT Id FROM Acc');
    await expect(page.getByRole('button', { name: /^Account/ })).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.getByRole('button', { name: /^Account/ }).click();
  await expect(editor).toHaveValue('SELECT Id FROM Account');
  await expect(page.getByText(/Schema loaded/)).toContainText('4 fields');

  await editor.fill('SELECT FROM Account');
  await editor.press('Home');
  for (let i = 0; i < 'SELECT'.length; i++) await editor.press('ArrowRight');
  await editor.press('Tab');
  await expect(editor).toHaveValue('SELECT Id, Name, NumberOfEmployees, IsActive__c FROM Account');
});

test('delete records needs confirmation', async ({ page, app }) => {
  await open(page, app, 'query');
  await page.getByRole('button', { name: 'Run query' }).click();
  await page.getByRole('checkbox', { name: 'Select row' }).first().check();
  await page.getByRole('button', { name: 'Delete selected' }).click();

  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Delete records' });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('textbox').fill('DELETE 1 RECORDS');
  await expect(confirm).toBeDisabled();
  expect(await app.callsTo('data delete record')).toHaveLength(0);

  await app.delay({ 'data delete record': 500 });
  await dialog.getByRole('textbox').fill('DELETE 1 RECORDS FROM Account');
  await confirm.dblclick();

  await expect(page.getByText('1 record(s) deleted')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'DevOnly Account One' })).toHaveCount(0);
  expect(await app.callsTo('data delete record')).toHaveLength(1);
});

test('runs from the keyboard', async ({ page, app }) => {
  await open(page, app, 'query');
  await page.getByRole('textbox', { name: 'SOQL query' }).press('ControlOrMeta+Enter');
  await expect(page.getByRole('cell', { name: 'DevOnly Account One' })).toBeVisible();
});

test('drops the rows of the org being left', async ({ page, app }) => {
  await open(page, app, 'query');
  await page.getByRole('button', { name: 'Run query' }).click();
  await expect(page.getByRole('cell', { name: 'DevOnly Account One' })).toBeVisible();
  await switchOrg(page, 'uat');
  await expect(page.getByRole('cell', { name: 'DevOnly Account One' })).toHaveCount(0);
});

test('a refused clipboard keeps the results on screen', async ({ page, app }) => {
  // The desktop app denies clipboard permission, so writing rejects.
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));
  });
  await open(page, app, 'query');
  await page.getByRole('button', { name: 'Run query' }).click();
  await page.getByRole('button', { name: 'Copy all' }).click();

  await expect(page.getByText('Could not copy to the clipboard')).toBeVisible();
  await expect(page.getByRole('cell', { name: 'DevOnly Account One' })).toBeVisible();
});
