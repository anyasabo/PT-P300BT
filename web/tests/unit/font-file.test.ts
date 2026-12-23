import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { featureTags } from '../../src/font-file';
import { FONT_PATH, REPO_ROOT } from '../helpers';

const bytes = readFileSync(FONT_PATH);
const file = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

test('finds the same features as printlabel.py', () => {
  const script =
    'import json, sys, printlabel; print(json.dumps(printlabel._lig_features(sys.argv[1])))';
  const out = execFileSync('uv', ['run', 'python', '-c', script, FONT_PATH], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  expect(featureTags(file)).toEqual(JSON.parse(out));
  expect(featureTags(file)).toContain('zero');
});

test('a file that is not a font, or is cut off, gives no result and no error', () => {
  expect(featureTags(new ArrayBuffer(0))).toBeNull();
  expect(featureTags(new TextEncoder().encode('wOF2 and more bytes').buffer)).toBeNull();
  for (let size = 0; size < 4000; size += 7) {
    expect(() => featureTags(file.slice(0, size))).not.toThrow();
  }
});
