/*
 * The print path as a user operates it: Connect, then PRINT, with a mock
 * printer behind the serial port. The Python tools give the expected bytes.
 */

import type { Page } from '@playwright/test';
import { GOLDEN, STRIP_PATH } from '../helpers';
import {
  connect,
  expect,
  installMockPrinter,
  openApp,
  previewChange,
  sentBytes,
  test,
} from './app-test';

test.beforeEach(async ({ page }) => {
  await openApp(page);
  await installMockPrinter(page);
});

async function printStrip(page: Page): Promise<void> {
  // The rulers have text, and its pixels are different on each platform.
  await page.uncheck('#lines');
  await previewChange(page, () => page.setInputFiles('#merge-file', STRIP_PATH));
  page.on('dialog', (d) => d.accept());
  await connect(page);
  await page.click('#print-btn');
  await expect(page.locator('#log')).toContainText('=> All done.');
}

test('PRINT sends the same bytes as the Python tools', async ({ page }) => {
  await printStrip(page);
  expect(await sentBytes(page)).toBe(GOLDEN.print_job.print);
});

test('No print sends the image and not the print command', async ({ page }) => {
  await page.check('#no_print');
  await printStrip(page);
  expect(await sentBytes(page)).toBe(GOLDEN.print_job.no_print);
});
