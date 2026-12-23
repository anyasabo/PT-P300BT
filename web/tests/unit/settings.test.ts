import { execFileSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';
import type { LabelArgs } from '../../src/label';
import {
  defaultSettings,
  FIELDS,
  fieldProblem,
  readSettings,
  SETTING_KEYS,
  toLabelArgs,
} from '../../src/settings';
import { baseArgs, FONT_PATH, REPO_ROOT } from '../helpers';

const content = { text: 'Hello', fontname: 'Fira Code', ligatures: '', images: [] };

test('the defaults are the defaults of printlabel.py', () => {
  const script =
    'import json, sys, printlabel; ' +
    "print(json.dumps(vars(printlabel.set_args().parse_args(['x', sys.argv[1], 'Hello']))))";
  const out = execFileSync('uv', ['run', 'python', '-c', script, FONT_PATH], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  const python = JSON.parse(out) as Record<string, unknown>;
  // The page has a preview, so it shows the rulers. merge is None in Python.
  const { fontname: _, lines, merge, ...web } = toLabelArgs(defaultSettings(), content);
  expect(lines).toBe(true);
  expect(merge).toEqual([]);
  const same = Object.fromEntries(Object.keys(web).map((key) => [key, python[key]]));
  expect(web).toEqual(same);
});

test('the test args are the default settings, without rulers', () => {
  const args: LabelArgs = { ...toLabelArgs(defaultSettings(), content), lines: false };
  expect(baseArgs()).toEqual(args);
});

test('an empty number field uses the default', () => {
  const settings = { ...defaultSettings(), line_spacing: null, y_merge: null };
  const args = toLabelArgs(settings, content);
  expect(args.line_spacing).toBe(1.2);
  expect(args.y_merge).toBe(12);
});

test('each default is in its limits', () => {
  for (const key of SETTING_KEYS) expect(fieldProblem(key, FIELDS[key].default)).toBeNull();
});

describe('readSettings', () => {
  test.each([null, 7, 'x', [], {}])('%j gives the defaults', (stored) => {
    expect(readSettings(stored)).toEqual(defaultSettings());
  });

  test('keeps the good values only', () => {
    const stored = { h_padding: 9, tab_width: 1e9, lines: 'yes', unknown: 1, fill: 'red' };
    expect(readSettings(stored)).toEqual({ ...defaultSettings(), h_padding: 9, fill: 'red' });
  });
});
