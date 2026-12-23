/*
 * The print path as a user operates it: Connect, then PRINT, with a mock
 * printer behind the serial port. The Python tools give the expected bytes.
 */

import { readFileSync } from 'node:fs';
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

async function startPrint(page: Page): Promise<void> {
  // The rulers have text, and its pixels are different on each platform.
  await page.uncheck('#lines');
  await previewChange(page, () => page.setInputFiles('#image-file', STRIP_PATH));
  await connect(page);
  await page.click('#print-btn');
  await page.click('#print-confirm');
}

async function printStrip(page: Page): Promise<void> {
  await startPrint(page);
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

test('the print keeps the label of the dialog, and one click prints one time', async ({ page }) => {
  await page.uncheck('#lines');
  // PRINT directly after a change: the live preview did not run yet.
  await connect(page);
  await page.setInputFiles('#image-file', STRIP_PATH);
  await expect(page.locator('#image-list li')).toHaveCount(1);
  await page.click('#print-btn');
  await expect(page.locator('#print-dialog')).toContainText('cm of tape that is 12 mm wide');
  await page.locator('#print-confirm').dblclick();
  await expect(page.locator('#message')).toHaveText('The label printed.');
  expect(await sentBytes(page)).toBe(GOLDEN.print_job.print);
});

test('Cancel prints nothing', async ({ page }) => {
  await connect(page);
  await previewChange(page, () => page.fill('#text', 'Hello'));
  await page.click('#print-btn');
  await page.keyboard.press('Escape');
  await expect(page.locator('#print-dialog')).toBeHidden();
  expect(await sentBytes(page)).toBe('');
});

test('each image prints as its own label, one after the other', async ({ page }) => {
  const buffer = readFileSync(STRIP_PATH);
  const files = ['a.png', 'b.png', 'c.png'].map((name) => ({
    name,
    mimeType: 'image/png',
    buffer,
  }));
  await page.uncheck('#lines');
  await page.setInputFiles('#image-file', files);
  await page.check('#separate_images');
  await expect(page.locator('#label-info')).toContainText('3 labels');
  await connect(page);
  await page.click('#print-btn');
  await expect(page.locator('#print-title')).toHaveText('Print 3 labels?');
  await page.click('#print-confirm');
  await expect(page.locator('#message')).toHaveText('3 labels printed.');
  // Between two labels the page asks for the status until the printer is ready.
  const one = GOLDEN.print_job.print;
  const ask = GOLDEN.control.get_status;
  expect(await sentBytes(page)).toBe([one, one, one].join(ask));
});

test('a printer that goes away during a print gives an error', async ({ page }) => {
  await installMockPrinter(page, { writeDelayMs: 40 });
  await previewChange(page, () => page.setInputFiles('#image-file', STRIP_PATH));
  await connect(page);
  await page.click('#print-btn');
  await page.click('#print-confirm');
  await expect(page.locator('#port-status')).toContainText('Sending the label');
  // Disconnect does not stop a job.
  await page.click('#connect-btn', { force: true });
  await expect(page.getByRole('alert')).toContainText('A print is in progress');
  await page.evaluate(() => window.mockPrinter.turnOff());
  await expect(page.getByRole('alert')).toContainText('The printer disconnected');
  await expect(page.locator('#port-status')).toHaveText('Not connected');
});

test('a loss after the print command tells the user to look at the tape', async ({ page }) => {
  await installMockPrinter(page, { turnOffAt: 'print' });
  await startPrint(page);
  await expect(page.locator('#error')).toContainText('Look at the tape');
});

test('a write that never ends does not block the page after a loss', async ({ page }) => {
  await installMockPrinter(page, { writeDelayMs: 20 });
  await startPrint(page);
  await expect(page.locator('#port-status')).toContainText('Sending');
  await page.evaluate(() => {
    window.mockPrinter.hang = true;
  });
  await page.waitForTimeout(100);
  await page.evaluate(() => window.mockPrinter.turnOff());
  await expect(page.locator('#error')).toContainText('The printer disconnected');
  await expect(page.locator('#port-status')).toHaveText('Not connected');
});
