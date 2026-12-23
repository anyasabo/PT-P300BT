# PT-P300BT

A label designer for the Brother PT-P300BT: Python tools and a web GUI. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the tasks and the tests.

## Rules

- Do not use pull requests. Commit to `main` and push. A push that passes CI deploys the live site, so run `mise run check` first.
- Do not edit a checkout that serves the page for a print. A file change reloads the page and drops the Bluetooth connection. Use a worktree, and set `PORT` to a different port.
- Update dependencies with `mise run update`. Use the latest stable versions.

## Web GUI

The priorities, in order:

1. The label is correct. `web/src/label.ts` is a port of `printlabel.py`. The parity and golden tests must not change without a decision.
2. No tape is wasted. Show an error before the print, not after it.
3. The page meets WCAG 2.2 AA. Use native HTML controls.
4. The page is small and has few dependencies.

Use Svelte 5 for the page. Do not import Svelte in the modules for the label, the printer and the settings.
