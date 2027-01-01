import { test, expect, open } from './app';

test('filters the inventory and links to a workspace', async ({ page, app }) => {
  await open(page, app, 'capabilities');
  await expect(page.getByRole('heading', { name: 'Implemented capabilities' })).toBeVisible();

  await page.getByPlaceholder('Filter features, workflows, or tools…').fill('Excel');
  await expect(page.getByRole('cell', { name: 'Row selection and Excel copy' })).toBeVisible();

  await page.getByRole('button', { name: 'Open SOQL query' }).first().click();
  await expect(page).toHaveURL(/#\/query$/);
});
