import AxeBuilder from '@axe-core/playwright';
import { test, expect, open } from './app';


for (const theme of ['dark', 'light']) {
  for (const hash of ['overview', 'capabilities', 'packages', 'org', 'limits', 'activities', 'history', 'saved', 'metadata', 'objects/Account', 'query', 'inspector', 'apex', 'tests', 'logs', 'editor', 'deploy', 'orgDeploy']) {
    test(`${hash} text meets WCAG AA contrast in the ${theme} theme`, async ({ page, app }) => {
      await page.addInitScript((value) => localStorage.setItem('sf-theme', value), theme);
      await open(page, app, hash);
      await expect(page.getByRole('main')).not.toBeEmpty();
      await expect(page.getByRole('main').getByRole('status')).toHaveCount(0);
      const result = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(result.violations.flatMap((violation) => violation.nodes.map((node) => node.failureSummary + ' ' + node.target))).toEqual([]);
    });
  }
}

for (const theme of ['dark', 'light']) {
  test(`toasts and link buttons meet WCAG AA contrast in the ${theme} theme`, async ({ page, app }) => {
    await page.addInitScript((value) => localStorage.setItem('sf-theme', value), theme);
    await open(page, app, 'metadata');
    await page.getByRole('button', { name: /^Apex 3 metadata types/ }).click();
    await page.getByRole('button', { name: /^CustomObject/ }).click();
    await page.getByRole('button', { name: 'Retrieve metadata' }).click();
    await expect(page.getByRole('button', { name: 'Track it' })).toBeVisible();
    // Colours are only final once the toast has finished fading in.
    await page.waitForTimeout(600);
    const result = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(result.violations.flatMap((violation) => violation.nodes.map((node) => node.failureSummary + ' ' + node.target))).toEqual([]);
  });
}

for (const theme of ['dark', 'light']) {
  test(`the dependency list meets WCAG AA contrast in the ${theme} theme`, async ({ page, app }) => {
    await page.addInitScript((value) => localStorage.setItem('sf-theme', value), theme);
    await open(page, app, 'orgDeploy');
    for (const [index, org] of ['dev', 'uat'].entries()) {
      await page.getByRole('combobox', { name: 'Choose an authorized org' }).nth(index).click();
      await page.getByRole('option', { name: new RegExp(`^${org}`) }).click();
      await expect(page.getByRole('listbox')).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Continue to metadata' }).click();
    await page.getByRole('button', { name: 'LightningComponentBundle', exact: true }).click();
    await page.getByRole('checkbox', { name: 'accountCard' }).check();
    await page.getByRole('button', { name: 'Compare with target' }).click();
    await page.getByRole('button', { name: 'Deployment settings' }).click();
    await expect(page.getByRole('checkbox', { name: 'ApexClass AccountHelper' })).toBeChecked();
    // Let the comparison toast finish fading in.
    await page.waitForTimeout(600);
    const result = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(result.violations.flatMap((violation) => violation.nodes.map((node) => node.failureSummary + ' ' + node.target))).toEqual([]);
    if (process.env.SHOTS) {
      await page.setViewportSize({ width: 1400, height: 1200 });
      await page.screenshot({ path: `${process.env.SHOTS}/dependencies-${theme}.png` });
    }
  });
}
