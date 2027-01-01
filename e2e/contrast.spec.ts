import AxeBuilder from '@axe-core/playwright';
import { test, expect, open } from './app';

// The React app is replaced rather than repaired, so only the Vue app is held to this.
test.skip(process.env.E2E_APP !== 'next', 'Vue app only');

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
