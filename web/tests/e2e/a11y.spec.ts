/* WCAG 2.2 AA checks with axe, in each state of the page. */

import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { connect, expect, installMockPrinter, openApp, setText, test } from './app-test';

// Known failures. docs/web-roadmap.md A6 and A8 remove them.
const KNOWN = ['color-contrast', 'target-size'];

async function expectNoViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .disableRules(KNOWN)
    .analyze();
  expect(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.html) }))).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test('the start page with all groups open', async ({ page }) => {
  await expectNoViolations(page);
});

test('a label in the preview and a connected printer', async ({ page }) => {
  await installMockPrinter(page);
  await setText(page, 'Hello');
  await connect(page);
  await expectNoViolations(page);
});

test('an error', async ({ page }) => {
  await page.click('#print-btn');
  await expectNoViolations(page);
});
