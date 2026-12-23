# TODO

**Date:** 2026-12-23.
**Branch:** `main` of `anyasabo/PT-P300BT`. The state of the web GUI is in [docs/web-roadmap.md](docs/web-roadmap.md).

The items are in priority order. The numbers of complete items are not used again. Each item is complete: you do not need to read the other items first.

## Context for all items

- This fork has a Python tool (`printlabel.py`, `ptgui.py`) and a web GUI (`web/src/`) for the Brother PT-P300BT label printer.
- The web GUI is a port of the Python tool. If you change the layout or the protocol, change both.
- Run `mise install && mise run setup` once. Run `mise run check` before each push. Refer to [CONTRIBUTING.md](CONTRIBUTING.md).
- The site is at https://anyasabo.github.io/PT-P300BT/. A push to `main` publishes it after all checks pass on Linux.
- Do not use pull requests. Push to `main`.
- Do not open upstream issues or pull requests.
- Write documents and commit messages in Simplified Technical English.
- Printed labels have 64 dots of print height: rows 12 to 75 of an 88-row image.

## Summary

| #   | Item                                     | Size   | Needs   |
| --- | ---------------------------------------- | ------ | ------- |
| 1   | Test the live site on the printer        | Small  | Printer |
| 6   | Measure the dot size                     | Small  | Printer |
| 9   | Find the extra dots above lowercase text | Small  | None    |
| 10  | Test the release and CodeQL workflows    | Small  | A tag   |
| 11  | Add Python test coverage                 | Medium | None    |
| 13  | Resolve the two parity differences       | Medium | Linux   |
| 15  | Draw emoji in Python on macOS            | Medium | A Mac   |

## 1. Test the live site on the printer

**Why:** the Svelte page did not print on a real printer yet. The Bluetooth retry did not operate in Chrome yet, because the last connections had a link already.

**Steps:**

1. Turn on the printer. Do not connect to it for 2 minutes, so that there is no Bluetooth link.
2. Open the live site in Chrome. The new address asks for the font and serial permissions again.
3. Click **Connect printer**. Select the entry that does not start with `cu.`.
4. Print `SOS`.
5. Do the other printer tests in [docs/web-roadmap.md](docs/web-roadmap.md).

**Done when:** the log shows `Attempt 1 failed` and then `Printer connected`, and the tops of the letters are complete on the tape.

**If it fails:** copy the page log and all of `chrome://device-log`. The cause is in `SerialTransport.open` in `web/src/printer.ts`. The root cause is [Chromium issue 569041183](https://issues.chromium.org/issues/569041183). The Bluetooth link stays up for about 6 seconds after the first attempt fails.

## 6. Measure the dot size

**Problem:** the code uses 0.149 mm for each dot. At 180 DPI one dot is 0.141 mm. Tape lengths on the screen, `--fixed-width` and `--text-size` can have an error of about 5%.

**Steps:**

1. Print a label with **Stretch text to** set to 100 mm. Add `|` at each end of the text, so that you can measure the distance.
2. Measure the printed length.

**Result:** a length of about 94 mm shows that 0.141 is correct.

**Where:** `MM_PER_DOT` in `web/src/label.ts`, each `0.149` in `printlabel.py` and `ptgui.py`, and `tests/test_build_label.py`. Use one constant in Python.

**Done when:** the printed length agrees with the setting. `MAX_RASTER_LINES` counts lines, so it does not change.

## 9. Find the extra dots above lowercase text

**Problem:** on text with lowercase ascenders, for example `hug` in TeX Gyre Adventor Bold, a sliver of about 8 dots goes on row 11. That row is above the printed area.

**Where:** find why the whole-dot measurements in `WebFont.getbbox` (`web/src/label/font.ts`) do not include it.

**Done when:** a test with this text has no ink above row 12.

## 10. Test the release and CodeQL workflows

**Problem:** the changes to `.github/workflows/build.yml` have not operated. It runs only on a `v*.*.*` tag, on Windows. The CodeQL workflow runs on `main` and on a schedule.

**Steps:** push a test tag such as `v0.0.1-test`, and examine the run. Then remove the tag and the release. Note that the workflow has a step that removes old releases.

**Check:** `printlabel.spec` with Python 3.15, and `mise exec` on Windows.

**Done when:** `printlabel.zip` has an executable that starts.

## 11. Add Python test coverage

**On 2026-10-31:** 34% in total. `printlabel.py` has 37%, `native/btcommon.py` has 22%, and `ptgui.py` has one test.

**Priority:**

1. The error paths of `labelmaker.do_print_job`. `tests/test_protocol_golden.py` has a fake printer and covers the usual path.
2. The `main()` argument errors.
3. The name selection in `btcommon.find_device`.

Do not add tests for the Tk windows. To test logic in `ptgui.py`, move it out of that file first.

**Done when:** the three areas have tests, and `pytest --cov` shows the increase.

## 13. Resolve the two parity differences

**Problem:** on Linux, `tab` and `unicode_esc` differ between Python and the web raster. They are in `KNOWN_DIFFERENCES` in `web/tests/unit/parity.test.ts`. For `tab`, the auto-fit stops at size 79 in Python and at 81 in the web GUI. The cause of `unicode_esc` is not known.

**Note:** these tests run on Linux only. On macOS, use a container: `node:26-bookworm` works.

**Done when:** the cases are in the normal list, or a comment gives the cause and the reason to keep the difference.

## 15. Draw emoji in Python on macOS

**Problem:** on macOS, `printlabel.py` and `ptgui.py` print an empty space for each emoji. The web GUI draws them correctly.

**Cause:** `_find_emoji_font` cannot read `Apple Color Emoji.ttc`, because `TTFont` needs `fontNumber` for a collection. The `except` hides the error. With `fontNumber=0`, `_emoji_raster_to_height` then fails, and the emoji has no width. The font has bitmaps only: Pillow accepts 20, 32, 40, 48, 64, 96 and 160 pixels, and no other size in a test of 11 sizes. It has no outline for the black emoji.

**Change:** set `fontNumber=0`, use the 160 pixel bitmap, and use the brightness limits for the black emoji.

**Done when:** a test on macOS finds ink in the emoji space.

## Rejected

- **Automatic split of one long text:** the user decided against it. The page can print each image as its own label, which is a different function. The length check stops bad prints, and a split by hand is fast. Also, flag pairs and the gaps between pairs use the same spaces, and several jobs waste about 2.6 cm of tape each.
- **Local Python bridge for printing:** it cannot operate from GitHub Pages.
- **Upstream pull requests:** upstream has no commit since 2026-09-16, and this fork has a different structure.
