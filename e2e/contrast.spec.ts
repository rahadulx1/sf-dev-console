import AxeBuilder from '@axe-core/playwright';
import { test, expect, open } from './app';

// The React app is replaced rather than repaired, so only the Vue app is held to this.
test.skip(process.env.E2E_APP !== 'next', 'Vue app only');

for (const theme of ['dark', 'light']) {
  for (const hash of ['overview', 'capabilities', 'packages']) {
    test(`${hash} text meets WCAG AA contrast in the ${theme} theme`, async ({ page, app }) => {
      await page.addInitScript((value) => localStorage.setItem('sf-theme', value), theme);
      await open(page, app, hash);
      await expect(page.getByRole('heading').first()).toBeVisible();
      const result = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(result.violations.flatMap((violation) => violation.nodes.map((node) => node.failureSummary + ' ' + node.target))).toEqual([]);
    });
  }
}
