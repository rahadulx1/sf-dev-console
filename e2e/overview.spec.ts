import { test, expect, open } from './app';

test('shows the org, recent work and shortcuts', async ({ page, app }) => {
  await open(page, app);
  await expect(page.getByRole('heading', { name: 'dev', level: 1 })).toBeVisible();
  await expect(page.getByRole('main').getByText('dev@example.com')).toBeVisible();
  await expect(page.getByRole('main').getByText('Production')).toBeVisible();
  await expect(page.getByText('No retrievals yet')).toBeVisible();
  // The update center belongs to the desktop app.
  await expect(page.getByText('Application updates')).toHaveCount(0);

  await page.getByRole('button', { name: /Run a SOQL query/ }).click();
  await expect(page).toHaveURL(/#\/query$/);
});

test('offers updates inside the desktop app', async ({ page, app }) => {
  await page.addInitScript(() => {
    const state = { status: 'idle', currentVersion: '1.2.3' };
    (window as any).desktopUpdater = {
      getState: async () => state,
      onState: () => () => {},
      check: async () => ({ ...state, status: 'current' }),
      download: async () => state,
      install: async () => state,
    };
  });
  await open(page, app);
  await expect(page.getByText('Application updates')).toBeVisible();
  await expect(page.getByText('v1.2.3')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check for updates' })).toBeEnabled();
});

test('authorizing an org runs the CLI web login', async ({ page, app }) => {
  await open(page, app);
  await page.getByRole('button', { name: 'Authorize new org' }).click();
  const dialog = page.getByRole('dialog', { name: 'Authorize a Salesforce org' });
  await dialog.getByRole('button', { name: /^Sandbox/ }).click();
  await dialog.getByPlaceholder('dev-sandbox').fill('qa');
  await dialog.getByRole('button', { name: 'Open Salesforce login' }).click();

  await expect(dialog).toHaveCount(0);
  const [login] = await app.callsTo('org login web');
  expect(login.args).toEqual(expect.arrayContaining(['--instance-url', 'https://test.salesforce.com', '--alias', 'qa']));
});

test('opens Salesforce for the active org', async ({ page, app }) => {
  // The CLI answers with a frontdoor URL; the test must not try to reach it.
  await page.context().route('https://dev.example.invalid/**', (route) => route.fulfill({ body: 'opened' }));
  await open(page, app);
  const tab = page.waitForEvent('popup');
  await page.getByRole('main').getByRole('button', { name: 'Open Salesforce' }).click();
  await expect(await tab).toHaveURL(/dev\.example\.invalid\/secur\/frontdoor\.jsp/);
});
