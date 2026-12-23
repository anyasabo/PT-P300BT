# Web GUI roadmap

This roadmap makes the web GUI correct, accessible and easier to maintain. The audit is from 2026-12-23, on commit `b72d5a2`. Line numbers refer to that commit.

[TODO.md](../TODO.md) has the printer, Python and release work. If an item is in the two files, this file gives only the TODO number.

## Result of the audit

The base is good: strict TypeScript, unit tests, browser tests, a small page and no external requests. The largest problems are wrong behavior, not style.

| Check                          | Result                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| Lighthouse, mobile             | Performance 97, accessibility 95, best practices 100, SEO 82                       |
| Lighthouse, desktop            | Performance 100, accessibility 95, best practices 100, SEO 82                      |
| axe, WCAG 2.2 A and AA         | 2 rules fail: `color-contrast` (2 elements) and `target-size` (3 checkboxes)       |
| Keyboard and layout, by script | More problems that axe does not find (A1 to A5, A7)                                |
| Page size after gzip           | 20 kB: 16 kB of script, 2 kB of CSS, 2 kB of HTML                                  |
| Browser tests in Chromium      | 35 pass, 1 is skipped                                                              |
| CI on `tooling`                | Fails since 2026-10-31. The only cause is the format of `TODO.md`                  |
| `npm audit`                    | 1 critical (Vite) and 1 moderate (semver). The two are only in the developer tools |

Performance needs no work. One build of a label takes approximately 1 ms.

The audit used the [web-quality-skills][wqs] and frontend-design skills that the DragonBreath fork uses. It used a production build and a mock serial port. It did not use a printer or a screen reader.

## Rules

- Write a test that fails. Then make the change.
- Make one pull request for each item, unless the item tells you to combine.
- Do not change the raster or the printer bytes in phases 2 and 3. The golden and parity tests must stay the same.
- The Python tool has the same layout code. If you change the layout or the protocol, change the two.
- Do not edit the checkout that serves port 8000 while a person prints. Vite reloads the page, and the reload drops the Bluetooth connection. Use a git worktree and a different port (T0).
- Sizes: S is less than half a day, M is 1 to 2 days, L is more than 2 days. A size is for a person.

## Phase 0: Make the checks reliable

Without T1 to T3, a failure in a later phase can go live.

| ID  | Item                                                                                                                                                                                                                                                                             | Size |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| T0  | Read the port from an environment variable, with 8000 as the default (`vite.config.ts:8`, `playwright.config.ts:8`). Playwright uses a server that already runs. Thus the browser tests of a worktree test the live checkout without a message, if that checkout uses port 8000. | S    |
| T1  | Format `TODO.md`, so that CI passes. Run `biome migrate` to remove the deprecated `recommended` field.                                                                                                                                                                           | S    |
| T2  | Deploy only after CI passes (TODO 3). The failed push of 2026-10-31 went live.                                                                                                                                                                                                   | S    |
| T3  | Update Vite to 8.4.5 or later, and the other npm packages. The advisory [GHSA-p4f5-76q4-ffq7][vite] applies to a server that the network can reach. Ours listens only on `127.0.0.1`, so the risk is low.                                                                        | S    |
| T4  | Add `@axe-core/playwright` to the browser tests. Test the empty page, all groups open, connected, an error, no Web Serial, and the hover colors. Add a list of the known failures, and remove each entry in phase 2.                                                             | S    |
| T5  | Test the real print path: click Connect, then PRINT, and compare the bytes at the mock port with a golden file.                                                                                                                                                                  | M    |
| T6  | Add `CLAUDE.md` with the priorities of the web GUI, and `.claude/settings.json` with the two skill plugins. Copy the pattern of the DragonBreath fork.                                                                                                                           | S    |

**Reason for T5:** `imageDataToBytes` (`web/src/app.ts:584`) makes the bytes that the printer gets. No test calls it. The test "the print flow writes the job" has its own conversion, and that conversion is different: one byte for each dot, with the ink inverted. An error in the real function makes bad labels and all tests pass.

## Phase 1: Correct behavior

| ID  | Problem                                                                                                                                                | Change                                                                                                                                                                                                                                                           | Size |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| B1  | Some input stops the browser tab: a text with only a zero-width space, or two lines with a line spacing of -1 or of 10000000.                          | Put a maximum on the font size in the auto-fit loops (`web/src/label.ts:1040`, `:1158`). Limit the line spacing, because the inner loop (`:1047`) counts down from it. Give an error if no size fits. Python has the same loops (`printlabel.py:1564`, `:1734`). | S    |
| B2  | **No print** does not stop the print (TODO 2). A test with the mock port shows the print command.                                                      | See TODO 2.                                                                                                                                                                                                                                                      | S    |
| B3  | PRINT can do nothing, with no message (TODO 4).                                                                                                        | See TODO 4.                                                                                                                                                                                                                                                      | S    |
| B4  | The page shows "Connected" after the printer goes away. The printer turns itself off when idle, so this is a usual case.                               | Listen for the `disconnect` event of the port, and for the end of the read stream. Show "Not connected" and the reason.                                                                                                                                          | S    |
| B5  | After a good connection, the status stays "Connecting over ...".                                                                                       | Set the status when the connection opens.                                                                                                                                                                                                                        | S    |
| B6  | A file that is not an image stays in the list. The preview then fails, and the message shows a `blob:` address and not the file name.                  | Decode the image when the user adds it. If this fails, show the file name and do not add the file.                                                                                                                                                               | S    |
| B7  | **Fixed width** with no text and no image gives an internal `drawImage` error.                                                                         | Check for an empty label before the fixed width step in `buildLabel`.                                                                                                                                                                                            | S    |
| B8  | A user can remove an image and then not add the same file again, because the file input keeps its value. The font input has the same problem (TODO 9). | Clear the value of the input after each use. Also call `URL.revokeObjectURL` for a removed image.                                                                                                                                                                | S    |
| B9  | "Label is too long" does not tell the user that all images join into one label.                                                                        | If the list has two or more images, add this to the message.                                                                                                                                                                                                     | S    |
| B10 | Number fields accept values that make no sense. Only the TAB width has a `min`, and no field has a `max`.                                              | Do this with M1: the limits are part of the settings table.                                                                                                                                                                                                      | -    |
| B11 | Disconnect stays active during a print, and it closes the connection in the middle of the job (`web/src/app.ts:715`).                                  | Block Disconnect until the job ends.                                                                                                                                                                                                                             | S    |

Do B1 first.

## Phase 2: Accessibility (WCAG 2.2 AA)

| ID  | Problem                                                                                                                                                                                 | WCAG         | Change                                                                                                                                                                                                                                                                               | Size |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---- |
| A1  | A keyboard cannot select an image, so a keyboard user cannot remove one. The items are `<li>` with a click handler (`web/src/app.ts:437`).                                              | 2.1.1, 4.1.2 | Give each image its own button "Remove NAME". Remove the selection and "Remove selected". After a removal, move the focus to the next button.                                                                                                                                        | S    |
| A2  | On a phone, the panel cuts off the PRINT button. At 320 px, "Save PNG" and the right column of number fields are also cut off.                                                          | 1.4.10       | Let the button row wrap. Use one column of fields on a narrow screen. Test at 320 px and 390 px.                                                                                                                                                                                     | S    |
| A3  | A screen reader does not hear the connection state, the result of a print or an error. No element is a live region, except the browser banner.                                          | 4.1.3        | First split `#status` into three elements, because the preview and the print progress write to it. One short print changes it 210 times. The raster size and the progress are not live. The connection state and the print result use `role="status"`. An error uses `role="alert"`. | M    |
| A4  | A long error is cut off after approximately 90 characters. A connection or print error has its full text only in the log. The preview message "too long" has it nowhere.                | None         | Let the status wrap. Put a print or connection error next to the buttons.                                                                                                                                                                                                            | S    |
| A5  | The focus goes to `<body>` when the user starts Connect with the keyboard, because the button becomes disabled.                                                                         | 2.4.3        | Keep the button active. Use `aria-disabled`, show "Connecting...", and ignore a second click. Do the same for PRINT.                                                                                                                                                                 | S    |
| A6  | Contrast is too low. The minimum is 4.5. Connect button: 3.86, and 2.65 with the pointer on it. Small hint text: 3.58. Placeholder of the text field: 4.10. "Preview" placeholder: 2.1. | 1.4.3        | Change these colors.                                                                                                                                                                                                                                                                 | S    |
| A7  | The border of fields has a contrast of 1.2. The minimum is 3. The focus style is different for fields and buttons, but it is visible.                                                   | 1.4.11       | Use a lighter border for fields. For consistency, set `color-scheme: dark` and one `:focus-visible` outline for all controls.                                                                                                                                                        | S    |
| A8  | Three checkboxes in "Printer tuning" are 16 px with no space between them. The minimum is 24 px.                                                                                        | 2.5.8        | Give each checkbox row a height of 24 px or more.                                                                                                                                                                                                                                    | S    |
| A9  | The preview is a canvas with no text alternative.                                                                                                                                       | 1.1.1        | Use `role="img"` and a label with the text, the length and the number of images.                                                                                                                                                                                                     | S    |
| A10 | "−" and "+" have only a `title`. Some hint text becomes part of the name of its field, for example the ligature status.                                                                 | 4.1.2        | Use "Zoom out" and "Zoom in" as names. Connect the hints with `aria-describedby`.                                                                                                                                                                                                    | S    |

Do A3 before A4. Combine A6 with A7 and A8.

Then do a test with VoiceOver on macOS: write a label, add and remove an image, connect, and print. A person must do this test.

Smaller items for the same phase:

- Use "Print" and not "PRINT" as the label. Some screen readers spell a word in capitals.
- Ctrl+P operates only with the Ctrl key, so it does not operate as Cmd+P on a Mac. Remove it or make it correct on the two systems.
- Use a `<dialog>` with the label length and the tape width in place of `confirm()`. A `<dialog>` does not stop the page. Thus copy the settings and set the busy state before it opens.
- Follow the light or dark theme of the system with `light-dark()`, as the DragonBreath UI does.
- Add a meta description. The other SEO findings (`robots.txt`, `llms.txt`) have no value for this page.

## Decision before phase 3: Svelte

**Recommendation:** move the page to Svelte 5 as part of phase 3. Keep `label.ts`, `printer.ts` and `settings.ts` free of Svelte.

- **For:** the DragonBreath UI already uses Svelte 5 with Vite, so the two projects have one set of idioms. The page state and the DOM are now kept equal by hand, and B4, B5 and A3 come from that. The settings table (M1) becomes one component for each field type.
- **Against:** the page has one screen, and phases 1 to 3 give most of the value. The upstream project uses plain JavaScript, so UI changes become harder to give back (TODO 15).
- **Cost:** M. The tests of T4 and T5 use the page as a user does, so they stay the same and show that the move is correct.

Decide before M1. M1 and M3 change the form and the DOM code, and a later move to Svelte writes the two again. If the answer is yes, M3 becomes the move: each new module is a component or a plain module. If the answer is no, do M3 as written.

## Phase 3: Structure

The modules have clear subjects, but `app.ts` (779 lines) and `label.ts` (1444 lines) are too large.

### M1. One table for the settings (M)

One new setting now needs a change in four places: `index.html`, `LabelArgs`, `makeArgs` and `baseArgs` in the tests. The defaults are in three of them. No test finds a difference.

Make `settings.ts` with one typed table: the key, the type, the default, the minimum, the maximum, the step and the label. Make the type, the defaults and the checks from it. If the answer to the Svelte decision is no, also make the form fields from it. Add a test that compares the defaults with the defaults of `printlabel.py`. The rulers are an exception: they are on in the page and off in Python.

### M2. Keep the work after a reload (S, needs M1)

A reload loses the text, the settings and the images. Save the text and the settings in `localStorage`, with a version number. Add "Reset to defaults". Images need IndexedDB. If a person needs them, add them later.

Then remove the F5 handler and the text "(F5)" on the button. The handler replaces the reload of the browser. Do not remove it before this item, because a reload now loses the label and the connection.

### M3. Split `app.ts` (M)

| New module      | Content                                                            |
| --------------- | ------------------------------------------------------------------ |
| `connection.ts` | Connect, disconnect, retry and the error text, with one state type |
| `preview.ts`    | Schedule, draw and zoom                                            |
| `fonts.ts`      | Installed fonts, styles and loaded files                           |
| `images.ts`     | The image list                                                     |
| `raster.ts`     | `imageDataToBytes` and `MAX_RASTER_LINES`                          |

Use one state for the connection (`disconnected`, `connecting`, `connected`, `printing`) in place of `connected`. The preview keeps its own state, because `busy` now also covers the preview, and that is the cause of B3. Phase 1 can add the state type with B4, and this item then only moves it.

In `preview.ts`, cancel the old timer for each change. Now 15 keys start 15 previews.

### M4. Split `label.ts` (M)

- Move the ligature code, the emoji code and the image code to their own modules.
- `buildLabel` has approximately 280 lines, with two almost equal branches for one line and for more lines. Make small functions for the fit, the measurement and the draw. The two branches round differently, so keep the difference until the parity tests show that you can remove it.
- Do not change `args` in `buildLabel` (TODO 9). It now changes the line spacing from 1.2 to 1.17 for some texts.
- Python keeps the same structure in one file. Add a comment to each function with the name of the Python function.

### M5. Remove the test globals (S, needs T5)

`window.PTLabel` and `window.PTPrinter` are only for the browser tests, but they are in the production page. Move those tests to Vitest, or set the globals only in a test build.

### M6. Security headers (S)

Add a Content Security Policy as a `<meta>` element at build time. GitHub Pages cannot send headers. The page needs `blob:` for images, and no external address. Fonts load from memory and need no `blob:`. The review of this roadmap tested `img-src blob:` with fonts and the ligature SVG, and the two operated. The risk is low now: the page has no external script and no `innerHTML` with user text.

## Phase 4: Features from real use

These come from the fastener labels that Anya printed on 2026-12-23.

| ID  | Item                                                                                                                                                     | Size |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| F1  | Print each image as its own label, one after the other. TODO "Rejected" refuses an automatic split of one long label. This is a different function.      | M    |
| F2  | Make the preview sharp and show the real dots at a true size. The "1:1 tape" zoom uses 203 DPI, but the printer has 180 DPI (`web/src/app.ts:409`).      | S    |
| F3  | Correct the dot size (TODO 6). The app shows labels longer than they are.                                                                                | S    |
| F4  | Remind the user before a long job to look at the cassette. The page already shows the length of tape. The printer does not report how much tape remains. | S    |

## Order

1. T0 to T3. Then CI protects the live site.
2. B1 and B2, because they stop the tab or use tape.
3. T4 to T6. Then the other items of phases 1 and 2.
4. The Svelte decision.
5. M1, then M2 and M3. Then M4 to M6.

F1 to F4 do not need the other phases, but F1 is easier after M3.

## Not in the plan

- **A service worker or offline mode:** the page loads in less than 1 s, and no person asked for it.
- **Translation:** the page has one user language now.
- **More speed work:** the measurements show no problem.

[wqs]: https://github.com/addyosmani/web-quality-skills/tree/afa8da942115f2961fdbfa80807ea0b232ff6c00
[vite]: https://github.com/advisories/GHSA-p4f5-76q4-ffq7
