/* WCAG 2.2 AA checks with axe, in each state of the page. */

import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { connect, expect, installMockPrinter, openApp, setText, test } from './app-test';

async function expectNoViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  expect(violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.html) }))).toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`${colorScheme} theme`, () => {
    test.use({ colorScheme });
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

    test('the help and the print dialog', async ({ page }) => {
      await page.click('#help-btn');
      await expectNoViolations(page);
      await page.keyboard.press('Escape');
      await installMockPrinter(page);
      await setText(page, 'Hello');
      await connect(page);
      await page.click('#print-btn');
      await expectNoViolations(page);
    });

    test('the pointer on each button', async ({ page }) => {
      for (const id of ['connect-btn', 'print-btn', 'refresh-btn']) {
        await page.hover(`#${id}`);
        await expectNoViolations(page);
      }
    });

    test('a phone', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 800 });
      await expectNoViolations(page);
    });

    test('an error', async ({ page }) => {
      await page.click('#print-btn');
      await expectNoViolations(page);
    });
  });
}
