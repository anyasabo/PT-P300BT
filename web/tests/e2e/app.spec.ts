/*
 * Browser tests of the page: the preview, the fonts, the settings and the
 * connection. The print path is in print.spec.ts, and the page without Web Serial
 * is in support.spec.ts.
 *
 * Tests that look at the rendered text load the fixture font first.
 */

import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { FIELDS } from '../../src/settings';
import { FONT_PATH, STRIP_PATH } from '../helpers';
import {
  connect,
  expect,
  installMockPrinter,
  LOADED_FAMILY,
  loadFixtureFont,
  openApp,
  optionValues,
  preview,
  previewChange,
  setText,
  test,
} from './app-test';

const PRINTER_SERVICE = '00001101-0000-1000-8000-00805f9b34fb';

type StubFont = Pick<FontData, 'family' | 'style' | 'postscriptName'>;

// Each font has the file of the fixture font, also as a local() font. Thus the tests
// do not depend on the fonts of the machine. The stub stays after a reload.
async function stubLocalFonts(page: Page, fonts: StubFont[]): Promise<void> {
  const stub = ({ fonts, file }: { fonts: StubFont[]; file: number[] }) => {
    const bytes = Uint8Array.from(file);
    const list = fonts.map((font) => ({ ...font, blob: async () => new Blob([bytes]) }));
    class FileFontFace extends FontFace {
      constructor(family: string, source: string | BufferSource) {
        super(family, typeof source === 'string' ? bytes : source);
      }
    }
    Object.assign(window, { queryLocalFonts: async () => list, FontFace: FileFontFace });
  };
  const arg = { fonts, file: [...readFileSync(FONT_PATH)] };
  await page.addInitScript(stub, arg);
  await page.evaluate(stub, arg);
}

// A Bluetooth port whose first open fails like Chrome's does on macOS.
async function stubPortThatOpensOnRetry(page: Page): Promise<void> {
  await page.evaluate((serviceClassId) => {
    let opens = 0;
    Object.assign(navigator.serial, {
      requestPort: async () => ({
        getInfo: () => ({ bluetoothServiceClassId: serviceClassId }),
        open: async () => {
          if (++opens === 1) {
            throw new DOMException('Failed to open serial port.', 'NetworkError');
          }
        },
        setSignals: async () => {},
        close: async () => {},
        readable: new ReadableStream(),
        writable: new WritableStream(),
      }),
    });
  }, PRINTER_SERVICE);
}

test.beforeEach(async ({ page }) => {
  await openApp(page);
});

test.describe('page load', () => {
  test('shows the app', async ({ page }) => {
    expect(await page.title()).not.toBe('');
    await expect(page.locator('#support-banner')).toBeHidden();
    await expect(page.locator('#canvas-wrap')).toContainText('The label shows here');
  });
});

test.describe('font list', () => {
  test('starts with the common fonts', async ({ page }) => {
    const fonts = await optionValues(page, '#fontname');
    expect(fonts.length).toBeGreaterThanOrEqual(20);
    expect(fonts).toContain('Arial');
    expect(fonts).toContain('DejaVu Sans Mono');
  });

  test('installed fonts replace the list and fill the Style list', async ({ page }) => {
    await expect(page.locator('#font-list-btn')).toBeVisible();
    await stubLocalFonts(page, [
      { family: 'Zed 3D', style: 'Regular', postscriptName: 'Test-Bold' },
      { family: 'Arial', style: 'Regular', postscriptName: 'Test-Regular' },
      { family: 'Arial', style: 'Bold', postscriptName: 'Test-Bold' },
    ]);
    await page.click('#font-list-btn');
    await expect(page.locator('#fontname option')).toHaveCount(2);
    expect(await optionValues(page, '#fontname')).toEqual(['Arial', 'Zed 3D']);
    await expect(page.locator('#fontname')).toHaveValue('Arial');
    await expect(page.locator('#fontstyle')).toHaveValue('Test-Regular');
    await expect.poll(() => optionValues(page, '#ligatures')).toContain('ss02');
    await page.selectOption('#fontname', 'Zed 3D');
    await expect(page.locator('#fontstyle')).toBeHidden();
  });

  test('the first click on the font list loads the installed fonts', async ({ page }) => {
    await expect(page.locator('#font-status')).toContainText('Click the font list');
    await stubLocalFonts(page, [
      { family: 'Zed 3D', style: 'Regular', postscriptName: 'Test-Bold' },
      { family: 'Arial', style: 'Regular', postscriptName: 'Test-Regular' },
    ]);
    await page.dispatchEvent('#fontname', 'mousedown');
    await expect(page.locator('#fontname option')).toHaveCount(2);
  });

  test('if the permission is denied, the second click opens the common fonts', async ({ page }) => {
    await page.evaluate(() => {
      const queryLocalFonts = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
      Object.assign(window, { queryLocalFonts });
    });
    const click = () =>
      page
        .locator('#fontname')
        .evaluate((select) =>
          select.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })),
        );
    expect(await click()).toBe(false);
    await expect(page.locator('#font-status')).toContainText('The font list failed');
    expect(await click()).toBe(true);
  });

  test('a reload keeps the font feature', async ({ page }) => {
    await stubLocalFonts(page, [
      { family: 'Arial', style: 'Regular', postscriptName: 'Test-Regular' },
    ]);
    await page.click('#font-list-btn');
    await expect.poll(() => optionValues(page, '#ligatures')).toContain('ss02');
    await page.selectOption('#ligatures', 'ss02');
    await openApp(page);
    await expect(page.locator('#font-status')).toContainText('Click the font list');
    await expect(page.locator('#ligatures')).toHaveValue('ss02');
  });

  test('a second font file with the same name changes the preview', async ({ page }) => {
    await loadFixtureFont(page);
    await setText(page, '0');
    // The same font with a different outline scale: unitsPerEm is at byte 18 of `head`.
    const file = readFileSync(FONT_PATH);
    const record = file.indexOf('head');
    const at = file.readUInt32BE(record + 8) + 18;
    const units = file.readUInt16BE(at);
    file.writeUInt16BE(units * 2, at);
    await previewChange(page, () =>
      page.setInputFiles('#font-upload', {
        name: 'FiraCode-subset.ttf',
        mimeType: 'font/ttf',
        buffer: file,
      }),
    );
  });

  test('Load font file adds the font and the preview uses it', async ({ page }) => {
    const before = await setText(page, 'Hello');
    const after = await previewChange(page, () => loadFixtureFont(page));
    await expect(page.locator('#fontname option:checked')).toHaveText(`${LOADED_FAMILY} (loaded)`);
    expect(after.ink).not.toBe(before.ink);
  });
});

test.describe('connect', () => {
  test('a failed connection gives feedback', async ({ page }) => {
    await page.evaluate((serviceClassId) => {
      Object.assign(navigator.serial, {
        requestPort: async () => ({
          connected: true,
          getInfo: () => ({ bluetoothServiceClassId: serviceClassId }),
          open: () =>
            new Promise((_, reject) => {
              setTimeout(
                () => reject(new DOMException('Failed to open serial port.', 'NetworkError')),
                500,
              );
            }),
        }),
      });
    }, PRINTER_SERVICE);
    await page.click('#connect-btn');
    const log = page.locator('#log');
    await expect(log).toContainText('Connecting over');
    await expect(page.locator('#connect-btn')).toBeFocused();
    await expect(page.locator('#port-status')).toContainText('Connecting');
    await expect(log).toContainText('direct Bluetooth');
    await expect(log).toContainText('Connection failed');
    await expect(log).toContainText('NetworkError, after ');
    // The user sees the error next to the buttons, and not only in the log.
    await expect(page.getByRole('alert')).toContainText('Check that the printer is on');
    // The page cannot see the cause, so the message gives both: the printer is
    // off, or the browser holds an old connection.
    await expect(log).toContainText('Check that the printer is on');
    await expect(log).toContainText('quit the browser fully');
    await expect(log).toContainText('port.connected is true');
    await expect(page.locator('#port-status')).toHaveText('Not connected');
  });

  test('the advice to quit the browser is only for a NetworkError', async ({ page }) => {
    await page.evaluate((serviceClassId) => {
      Object.assign(navigator.serial, {
        requestPort: async () => ({
          getInfo: () => ({ bluetoothServiceClassId: serviceClassId }),
          open: async () => {
            throw new DOMException('The port is already open.', 'InvalidStateError');
          },
        }),
      });
    }, PRINTER_SERVICE);
    await page.click('#connect-btn');
    await expect(page.locator('#log')).toContainText('InvalidStateError, after ');
    await expect(page.locator('#log')).not.toContainText('quit the browser');
  });

  test('a Bluetooth open is retried', async ({ page }) => {
    await stubPortThatOpensOnRetry(page);
    await page.click('#connect-btn');
    await expect(page.locator('#log')).toContainText('Printer connected');
    await expect(page.locator('#log')).toContainText('Attempt 1 failed, retrying');
    await expect(page.locator('#port-status')).toHaveText('Connected');
  });

  test('a label over the printer limit is warned about and not sent', async ({ page }) => {
    await loadFixtureFont(page);
    await stubPortThatOpensOnRetry(page);
    await page.click('#connect-btn');
    await expect(page.locator('#port-status')).toHaveText('Connected');

    await page.fill('#text', 'W'.repeat(100));
    await expect(page.locator('#label-problem')).toContainText('too long');

    await page.click('#print-btn');
    await expect(page.getByRole('alert')).toContainText('The label is too long');
    await expect(page.locator('#print-dialog')).toBeHidden();
    const log = page.locator('#log');
    await expect(log).not.toContainText('Querying printer status');
  });
});

test.describe('ligatures', () => {
  test.beforeEach(async ({ page }) => {
    await loadFixtureFont(page);
  });

  test('the list starts with (off) and the status names the result', async ({ page }) => {
    const options = await optionValues(page, '#ligatures');
    expect(options[0]).toBe('');
    expect(options).not.toContain('liga');
    await expect(page.locator('#ligature-status')).toContainText('OpenType feature');
  });

  test('the list offers the features of a monospaced font', async ({ page }) => {
    expect(await optionValues(page, '#ligatures')).toContain('ss02');
  });

  test('a GSUB feature changes the preview', async ({ page }) => {
    const off = await setText(page, '000');
    const on = await previewChange(page, () => page.selectOption('#ligatures', 'zero'));
    expect(on.ink).not.toBe(off.ink);
    const back = await previewChange(page, () => page.selectOption('#ligatures', ''));
    expect(back.ink).toBe(off.ink);
  });

  test('a feature render keeps the loaded font', async ({ page }) => {
    const dots = () =>
      page.evaluate(() => {
        const c = document.querySelector<HTMLCanvasElement>('#preview-canvas');
        const d = c?.getContext('2d')?.getImageData(0, 0, c.width, c.height).data ?? [];
        return Array.from(d)
          .filter((_, i) => i % 4 === 0)
          .map((v) => (v < 128 ? 1 : 0));
      });
    await setText(page, 'HIW');
    const plain = await dots();
    await page.selectOption('#ligatures', 'ss01');
    await page.waitForTimeout(400); // longer than the 150 ms preview delay
    const feature = await dots();
    const ink = plain.filter((v) => v === 1).length;
    expect(plain.filter((v, i) => v !== feature[i]).length / ink).toBeLessThan(0.2);
  });
});

test.describe('preview', () => {
  test.beforeEach(async ({ page }) => {
    await loadFixtureFont(page);
  });

  test('renders text and reports the raster', async ({ page }) => {
    const p = await setText(page, 'Hello');
    expect(p.ink).toBeGreaterThan(0);
    await expect(page.locator('#label-info')).toContainText('cm of tape');
  });

  test('renders multiline text', async ({ page }) => {
    const p = await setText(page, 'Line1\nLine2');
    expect(p.ink).toBeGreaterThan(0);
    await expect(page.locator('#label-info')).toContainText('cm of tape');
  });

  test('renders emoji', async ({ page }) => {
    const p = await setText(page, 'A\u{1F60C}B');
    expect(p.ink).toBeGreaterThan(0);
  });

  test('renders with uniform font sizing', async ({ page }) => {
    await page.check('#uniform_font');
    const p1 = await setText(page, 'acca');
    const p2 = await setText(page, 'accal');
    expect(p1.ink).toBeGreaterThan(0);
    expect(p2.ink).toBeGreaterThan(0);
  });

  test('renders with a fixed width', async ({ page }) => {
    await setText(page, 'Hi');
    await previewChange(page, () => page.fill('#fixed_width', '30'));
    await expect(page.locator('#label-info')).toContainText('cm of tape');
  });

  test('renders with a font scale', async ({ page }) => {
    await setText(page, 'Scale');
    const p = await previewChange(page, () => page.fill('#font_scale', '60'));
    expect(p.ink).toBeGreaterThan(0);
  });

  test('renders with centered text', async ({ page }) => {
    await setText(page, 'Center');
    await page.check('#center_text');
    await expect.poll(async () => (await preview(page)).ink).toBeGreaterThan(0);
  });

  test('renders rulers', async ({ page }) => {
    // Rulers are on by default.
    await setText(page, 'Rulers');
    await previewChange(page, () => page.uncheck('#lines'));
    const p = await previewChange(page, () => page.check('#lines'));
    expect(p.ink).toBeGreaterThan(0);
  });

  test('renders unicode escapes', async ({ page }) => {
    await setText(page, '\\u0041\\u0042');
    const p = await previewChange(page, () => page.check('#unicode'));
    expect(p.ink).toBeGreaterThan(0);
  });

  test('renders a TAB', async ({ page }) => {
    const p = await setText(page, 'a\tb');
    expect(p.ink).toBeGreaterThan(0);
  });

  test('shows the converted raster', async ({ page }) => {
    const normal = await setText(page, 'Raster');
    const conv = await previewChange(page, () => page.check('#preview_conv'));
    expect(conv.w).toBe(128);
    expect(conv.w).not.toBe(normal.w);
  });

  test('zoom buttons change the zoom', async ({ page }) => {
    await setText(page, 'Zoom');
    const zoomInfo = page.locator('#zoom-info');
    const before = await zoomInfo.textContent();
    await page.click('#zoom-in');
    const afterIn = await zoomInfo.textContent();
    expect(afterIn).not.toBe(before);
    await page.click('#zoom-fit');
    const afterFit = await zoomInfo.textContent();
    expect(afterFit).not.toBe(afterIn);
    await page.click('#zoom-tape');
    expect(await zoomInfo.textContent()).not.toBe(afterFit);
  });

  test('Save PNG downloads a .png', async ({ page }) => {
    await setText(page, 'Save');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-png')]);
    expect(download.suggestedFilename()).toMatch(/\.png$/i);
  });

  test('the refresh button re-renders', async ({ page }) => {
    await setText(page, 'Refresh');
    await page.click('#refresh-btn');
    await expect.poll(async () => (await preview(page)).ink).toBeGreaterThan(0);
  });

  test('with live preview off only refresh renders', async ({ page }) => {
    await setText(page, 'Hello');
    await page.uncheck('#auto_preview');
    // The click blurs the text box, and that `change` queued one more preview.
    await page.waitForTimeout(400); // longer than the 150 ms preview delay
    await page.fill('#text', 'NoLive');
    await page.waitForTimeout(400);
    const before = await preview(page);
    const after = await previewChange(page, () => page.click('#refresh-btn'));
    expect(before.ink).not.toBe(after.ink);
    await page.check('#auto_preview');
  });

  test('Emoji fill print area does not move plain text', async ({ page }) => {
    const before = await setText(page, 'Hello');
    await page.check('#emoji_print_area');
    await page.waitForTimeout(400); // longer than the 150 ms preview delay
    expect(await preview(page)).toEqual(before);

    // A label with an emoji proves that the option has an effect.
    await page.uncheck('#emoji_print_area');
    await setText(page, 'A\u{1F60C}B');
    await previewChange(page, () => page.check('#emoji_print_area'));
  });
});

test('print without a connection gives an error', async ({ page }) => {
  await page.click('#print-btn');
  await expect(page.getByRole('alert')).toContainText('Connect the printer first');
});

test('an image without text is a label with the size of the image', async ({ page }) => {
  await page.setInputFiles('#image-file', STRIP_PATH);
  await expect.poll(async () => (await preview(page)).w).toBe(48);
});

test('each setting of the table is in the form, with its default', async ({ page }) => {
  for (const [key, field] of Object.entries(FIELDS)) {
    const control = page.locator(`#${key}`);
    if (field.type === 'check') await expect(control).toBeChecked({ checked: field.default });
    else await expect(control).toHaveValue(String(field.default));
  }
});

test('a value out of range shows the limits and stops the print', async ({ page }) => {
  await installMockPrinter(page);
  await connect(page);
  await setText(page, 'Hello');
  await page.fill('#line_spacing', '-1');
  await expect(page.locator('#line_spacing')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#line_spacing-problem')).toHaveText('Use a value from 0.1 to 10.');
  await page.click('#print-btn');
  await expect(page.getByRole('alert')).toContainText('Line spacing');
  await page.fill('#line_spacing', '');
  await expect(page.locator('#label-problem')).toBeHidden();
});

test.describe('images', () => {
  test('a keyboard can remove an image, and the focus stays near it', async ({ page }) => {
    const buffer = readFileSync(STRIP_PATH);
    const files = ['a.png', 'b.png'].map((name) => ({ name, mimeType: 'image/png', buffer }));
    await page.setInputFiles('#image-file', files);
    await expect(page.locator('#image-list li')).toHaveCount(2);
    await page.getByRole('button', { name: 'Remove a.png' }).press('Enter');
    await expect(page.getByRole('button', { name: 'Remove b.png' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('#image-add')).toBeFocused();
  });

  test('the same image can come back after a removal', async ({ page }) => {
    await page.setInputFiles('#image-file', STRIP_PATH);
    await page.getByRole('button', { name: 'Remove strip.png' }).click();
    await expect(page.locator('#image-list')).toBeHidden();
    await page.setInputFiles('#image-file', STRIP_PATH);
    await expect(page.locator('#image-list li')).toHaveCount(1);
  });

  test('a file that is not an image gives its name and does not stay', async ({ page }) => {
    const buffer = Buffer.from('not an image');
    await page.setInputFiles('#image-file', { name: 'notes.png', mimeType: 'image/png', buffer });
    await expect(page.getByRole('alert')).toContainText('cannot read this image: notes.png');
    await expect(page.locator('#image-list')).toBeHidden();
  });

  test('images that are too long together give advice about separate labels', async ({ page }) => {
    const buffer = readFileSync(STRIP_PATH);
    const files = ['a.png', 'b.png'].map((name) => ({ name, mimeType: 'image/png', buffer }));
    await page.setInputFiles('#image-file', files);
    await page.fill('#merge_gap', '1000');
    await page.fill('#resize', '10');
    await page.fill('#text', 'W'.repeat(60));
    await expect(page.locator('#label-problem')).toContainText('Print each image as its own label');
  });
});

test.describe('messages', () => {
  test('no message stays after the next action', async ({ page }) => {
    await installMockPrinter(page);
    await page.click('#print-btn');
    await expect(page.getByRole('alert')).toContainText('Connect the printer first');
    await connect(page);
    await expect(page.getByRole('alert')).toBeEmpty();
  });

  test('a printer that turns itself off is not shown as connected', async ({ page }) => {
    await installMockPrinter(page);
    await connect(page);
    await page.evaluate(() => window.mockPrinter.turnOff());
    await expect(page.locator('#port-status')).toHaveText('Not connected');
    await expect(page.getByRole('alert')).toContainText('turns itself off when idle');
    await connect(page);
    await expect(page.getByRole('alert')).toBeEmpty();
  });

  test('without live preview, an old preview says so', async ({ page }) => {
    await setText(page, 'Hello');
    await page.uncheck('#auto_preview');
    await page.fill('#text', 'Other');
    await expect(page.locator('#label-info')).toContainText('This preview is old');
    await page.click('#refresh-btn');
    await expect(page.locator('#label-info')).toContainText('cm of tape');
  });
});

test.describe('after a reload', () => {
  test('the text and the settings are the same', async ({ page }) => {
    await page.fill('#text', 'Keep me');
    await page.fill('#h_padding', '20');
    await page.selectOption('#fontname', 'Georgia');
    await page.check('#no_print');
    await openApp(page);
    await expect(page.locator('#text')).toHaveValue('Keep me');
    await expect(page.locator('#h_padding')).toHaveValue('20');
    await expect(page.locator('#fontname')).toHaveValue('Georgia');
    await expect(page.locator('#no_print')).not.toBeChecked(); // only for one time
    await page.click('#reset-settings');
    await expect(page.locator('#h_padding')).toHaveValue('5');
    await expect(page.locator('#text')).toHaveValue('Keep me');
  });

  test('data that is not correct gives the defaults', async ({ page }) => {
    await page.evaluate(() => {
      const settings = { line_spacing: -1, h_padding: 'x', tab_width: 4 };
      localStorage.setItem('pt-p300bt.label', JSON.stringify({ version: 1, settings }));
    });
    // The page saves on each change, so stop it from saving over the bad data.
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {};
    });
    await openApp(page);
    await expect(page.locator('#line_spacing')).toHaveValue('1.2');
    await expect(page.locator('#h_padding')).toHaveValue('5');
    await expect(page.locator('#tab_width')).toHaveValue('4');
  });
});

test('the help opens, has the link to the repository, and closes with Escape', async ({ page }) => {
  await page.click('#help-btn');
  const help = page.getByRole('dialog', { name: 'Help' });
  await expect(help).toBeVisible();
  await expect(help.getByRole('link', { name: 'GitHub repository' })).toHaveAttribute(
    'href',
    'https://github.com/anyasabo/PT-P300BT',
  );
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(page.locator('#help-btn')).toBeFocused();
});

for (const width of [320, 390]) {
  test(`at ${width} px, nothing is cut off`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await setText(page, 'A label that is much wider than the screen');
    const cut = await page.evaluate(() => {
      const outside = [...document.querySelectorAll('button, input, select, a, textarea')].filter(
        (el) => el.getBoundingClientRect().right > document.documentElement.clientWidth,
      );
      return outside.map((el) => el.id || el.textContent);
    });
    expect(cut).toEqual([]);
    const { scrollWidth, clientWidth } = await page.evaluate(() => document.documentElement);
    expect(scrollWidth).toBe(clientWidth);
  });
}

test('without live preview, an old problem goes away with a change', async ({ page }) => {
  await setText(page, 'W'.repeat(300));
  await expect(page.locator('#label-problem')).toContainText('too long');
  await page.uncheck('#auto_preview');
  await page.fill('#text', 'a');
  await expect(page.locator('#label-info')).toContainText('This preview is old');
  await expect(page.locator('#label-problem')).toBeHidden();
});
