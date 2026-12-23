# Web GUI

The state and the plan of the web GUI (`web/`). The printer work and the Python work are in [TODO.md](../TODO.md).

## State

Updated 2026-12-23. The audit with [web-quality-skills][wqs] at `afa8da9` gave a roadmap. All its items that need no printer and no person are complete.

| Subject       | State                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------- |
| Page          | Svelte 5 components, with one state class in `web/src/designer.svelte.ts`                 |
| Settings      | One table in `web/src/settings.ts`. A test compares its defaults with `printlabel.py`.    |
| Label         | `web/src/label.ts` and `web/src/label/`. The parity tests compare it with Python.         |
| Print path    | A browser test clicks Connect and Print, and compares all bytes with the Python tools.    |
| Accessibility | axe finds no WCAG 2.2 AA violation in the tested states, in the light and the dark theme. |
| Deploy        | A push to `main` deploys only after all checks pass on Linux.                             |
| Versions      | `mise run update` updates everything. No package is older than its latest stable version. |
| JavaScript    | 43.6 kB with gzip. It was 15.6 kB before Svelte.                                          |

## Decisions

- **No pull requests.** Commit to `main`, and run `mise run check` before a push.
- **No upstream contributions.** Upstream has no commit since 2026-09-16.
- **Svelte 5 for the page only.** The label, printer and settings modules do not import Svelte. Vitest thus tests them without a page.
- **Biome and not Prettier with ESLint.** Biome reads Svelte files, and `typescript-eslint` does not support TypeScript 7.
- **Text on each label.** With "Print each image as its own label", each label has the text.
- **No kept images.** `localStorage` keeps the text and the settings. Images need IndexedDB. If a person needs them, add them.
- **No kept "Test without a print".** After a reload, Print must print.

## Work that needs a person

### 1. Print on the real printer

The tests of the new page use a mock printer. The bytes of one label are the same as from Python. These parts are new, and only a printer can show that they are correct:

1. Print one label.
2. Print three images with "Print each image as its own label". The page asks for the status between two labels, until the printer is ready (`waitUntilReady` in `web/src/printer.ts`).
3. Connect, and wait until the printer turns itself off. The page must show "Not connected".
4. Turn on "Test without a print" and send a label. The printer must use no tape. Then print a label and make sure that it is correct.

Item 1 of [TODO.md](../TODO.md) has the test of the first Bluetooth connection.

### 2. Measure the dot size

Refer to item 6 of [TODO.md](../TODO.md). The page uses 0.149 mm for each dot, but 180 DPI gives 0.141 mm. The length on the page and the "Real size" zoom use this value. Thus they can be about 5% too large.

### 3. Listen with VoiceOver

axe finds errors, but it does not show how easy the page is to use. With VoiceOver on macOS, write a label, add and remove an image, connect, and print.

## Not in the plan

- **A service worker or offline mode:** the page loads in less than 1 s, and no person asked for it.
- **Translation:** the page has one user language now.
- **More speed work:** the measurements show no problem.

[wqs]: https://github.com/addyosmani/web-quality-skills/tree/afa8da942115f2961fdbfa80807ea0b232ff6c00
