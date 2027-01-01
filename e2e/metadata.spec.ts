import { test, expect, open } from './app';

test('browses types, selects components and previews package.xml', async ({ page, app }) => {
  await open(page, app, 'metadata');
  await page.getByRole('button', { name: 'ApexClass', exact: true }).click();
  await page.getByRole('checkbox', { name: 'AccountService' }).check();
  await expect(page.getByText('1 selected')).toBeVisible();

  await page.getByPlaceholder('Search ApexClass components by API name…').fill('Helper');
  await expect(page.getByRole('checkbox', { name: 'AccountService' })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'NewHelper' })).toBeVisible();

  await page.getByRole('button', { name: 'Preview package.xml' }).click();
  const dialog = page.getByRole('dialog', { name: 'package.xml preview' });
  await expect(dialog).toContainText('<members>AccountService</members>');
  await dialog.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Remove ApexClass' }).click();
  await expect(page.getByText('Nothing selected')).toBeVisible();
});

test('a preset selects its types and Retrieve metadata starts one job', async ({ page, app }) => {
  await open(page, app, 'metadata');
  await page.getByRole('button', { name: /^Apex 3 metadata types/ }).click();
  await expect(page.getByRole('button', { name: 'Remove ApexTestSuite' })).toBeVisible();

  await page.getByRole('button', { name: 'Retrieve metadata' }).click();
  await expect(page.getByText('Retrieval started')).toBeVisible();
  await expect.poll(async () => (await app.callsTo('project retrieve start')).length).toBe(1);
});

test('uploads a package.xml, previews changes and retrieves it', async ({ page, app }) => {
  await open(page, app, 'metadata');
  await page.locator('input[type=file]').setInputFiles({
    name: 'package.xml',
    mimeType: 'text/xml',
    buffer: Buffer.from('<?xml version="1.0"?><Package xmlns="http://soap.sforce.com/2006/04/metadata"><version>65.0</version></Package>'),
  });
  await expect(page.getByText('Manifest validated')).toBeVisible();

  await page.getByRole('button', { name: 'Preview retrieve changes' }).click();
  await expect(page.getByText('"toRetrieve"')).toBeVisible();

  await page.getByRole('button', { name: 'Retrieve uploaded manifest' }).click();
  await expect.poll(async () => (await app.callsTo('project retrieve start')).length).toBe(1);
});

test('exports a chosen Flow version', async ({ page, app }) => {
  await open(page, app, 'metadata');
  await page.getByRole('button', { name: /Flow export/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Export a Flow version' });
  await dialog.getByRole('radio', { name: /Version 3/ }).check();
  await dialog.getByRole('button', { name: 'Export selected version' }).click();

  await expect(page.getByText('Flow export started')).toBeVisible();
  await expect.poll(async () => (await app.callsTo('project retrieve start')).length).toBe(1);
});

test('selects a whole type, and the retrieval toast links to history', async ({ page, app }) => {
  await open(page, app, 'metadata');
  await page.getByRole('button', { name: 'ApexClass', exact: true }).click();
  await page.getByRole('button', { name: 'Select entire type' }).click();
  await expect(page.getByRole('checkbox', { name: 'AccountService' })).toBeDisabled();
  await expect(page.getByText('All components')).toBeVisible();

  await page.getByRole('button', { name: 'Retrieve metadata' }).click();
  await page.getByRole('button', { name: 'Track it' }).click();
  await expect(page).toHaveURL(/#\/history$/);
});
