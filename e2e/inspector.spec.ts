import { test, expect, open } from './app';

test('loads a record and saves a typed edit once', async ({ page, app }) => {
  await open(page, app, 'inspector');
  await page.getByLabel('Salesforce record ID').fill('001000000000001AAA');
  await page.getByRole('button', { name: 'Inspect', exact: true }).click();
  await expect(page.getByRole('main').getByText('DevOnly Account One')).toBeVisible();

  await page.getByRole('button', { name: 'Edit record' }).click();
  await page.getByPlaceholder('Filter fields…').fill('Account Name');
  await expect(page.getByText(/NumberOfEmployees/)).toHaveCount(0);
  await page.getByRole('main').getByRole('textbox').last().fill('Renamed Account');
  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByText('1 field updated')).toBeVisible();
  const updates = await app.callsTo('data update record');
  expect(updates).toHaveLength(1);
  expect(updates[0].args).toEqual(expect.arrayContaining(['--values', "Name='Renamed Account'"]));
});

test('saves to the record on screen, even if another ID was typed while it loaded', async ({ page, app }) => {
  await open(page, app, 'inspector');
  await app.delay({ 'data get record': 800 });
  const id = page.getByLabel('Salesforce record ID');
  await id.fill('001000000000001AAA');
  await page.getByRole('button', { name: 'Inspect', exact: true }).click();
  await id.fill('001000000000002AAA');

  await page.getByRole('button', { name: 'Edit record' }).click();
  await page.getByPlaceholder('Filter fields…').fill('Account Name');
  await page.getByRole('main').getByRole('textbox').last().fill('Renamed Account');
  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(page.getByText('1 field updated')).toBeVisible();
  const [update] = await app.callsTo('data update record');
  expect(update.args).toContain('001000000000001AAA');
});
