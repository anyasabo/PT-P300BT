# PT-P300BT Label Designer — Web

Browser version of the printlabel tool for the Brother PT-P300BT
label printer. It provides a HTML/CSS/JavaScript application to print over Bluetooth using the **Web Serial API**
(Bluetooth Classic RFCOMM/SPP).

The **Help** button on the page has the instructions and the answers to common questions. The source of that text is `src/components/HelpDialog.svelte`.

## Files

| Path                      | Purpose                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `index.html`              | The page. `src/main.ts` starts the app in it.                                                                |
| `src/App.svelte`          | The layout, the live preview and the keyboard shortcut.                                                      |
| `src/components/`         | The parts of the page.                                                                                       |
| `src/designer.svelte.ts`  | The state of the page and its actions. All text about the state comes from here.                             |
| `src/settings.ts`         | One table with all settings: names, defaults, limits and labels. The form and the args use it.               |
| `src/label.ts`            | The label algorithms. They are a port of `printlabel.py`.                                                    |
| `src/raster.ts`           | From the label to the bytes for the printer, and the length limit.                                           |
| `src/printer.ts`          | The protocol and the Web Serial transport. They are a port of `ptcbp.py`, `ptstatus.py` and `labelmaker.py`. |
| `src/fonts.ts`            | The installed fonts and the loaded font files.                                                               |
| `src/connection-error.ts` | The text for a failed connection.                                                                            |
| `src/store.ts`            | Keeps the text and the settings in `localStorage`.                                                           |
| `src/zoom.ts`             | The scale of the preview.                                                                                    |
| `tests/unit/`             | Vitest tests for the modules without the page, and the parity with Python.                                   |
| `tests/e2e/`              | Playwright tests for the page, with a mock printer.                                                          |

To add a setting, add it to the table in `src/settings.ts` and to a group in `src/components/Controls.svelte`.

## Running it

Web Serial needs a **secure context**. `file://` shows the preview, but the serial port does not operate. Run the page from a server:

```bash
mise run dev
# then open http://localhost:8000/ in Chrome or Edge
```

## Browser support

| Browser                       | Preview & algorithms | Bluetooth printing                                                             |
| ----------------------------- | -------------------- | ------------------------------------------------------------------------------ |
| Chrome / Edge (desktop, 117+) | ✅                   | ✅ (Web Serial + RFCOMM/SPP)                                                   |
| Chrome on Android             | ✅                   | ✅                                                                             |
| Firefox 155+ (desktop)        | ✅                   | ⚠️ (Web Serial present; RFCOMM/SPP support may vary — Chrome/Edge recommended) |
| Older Firefox                 | ✅                   | ❌ (no Web Serial)                                                             |
| Safari (macOS/iOS)            | ✅                   | ❌ (no Web Serial)                                                             |

The page looks for a `requestPort()` that operates, because older versions of Firefox have a `navigator.serial` without it. If there is none, the page shows a banner and turns off the print. The preview still operates.

**Connect printer** opens the port chooser of the browser. The page asks for the standard SPP service class (`00001101-…`), so Chrome reaches the printer without a serial port of the operating system.

Chrome 159 on macOS can keep an old connection after a disconnect. Each new attempt then fails until the browser quits. A restart of the printer or of Bluetooth does not help.

## Tests

Refer to [CONTRIBUTING.md](../CONTRIBUTING.md).
