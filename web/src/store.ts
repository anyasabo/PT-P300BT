/*
 * store.ts — keeps the label in the browser, so that a reload does not lose it.
 *
 * Images and loaded font files are not kept: they are too large for localStorage.
 */

import { readSettings, type Settings } from './settings';

const KEY = 'pt-p300bt.label';
// If a change makes old data wrong, increase this. Old data is then ignored.
const VERSION = 1;

export interface SavedLabel {
  text: string;
  settings: Settings;
  separateImages: boolean;
  fontFamily: string;
  fontStyle: string;
  ligatures: string;
}

export function saveLabel(label: SavedLabel): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ version: VERSION, ...label }));
  } catch {
    // The storage is full or not permitted. The page operates without it.
  }
}

export function loadLabel(): SavedLabel | null {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
  if (data?.version !== VERSION) return null;
  const text = (key: string) => (typeof data[key] === 'string' ? data[key] : '');
  return {
    text: text('text'),
    // A test print is for one time. After a reload, Print must print.
    settings: { ...readSettings(data.settings), no_print: false },
    separateImages: data.separateImages === true,
    fontFamily: text('fontFamily'),
    fontStyle: text('fontStyle'),
    ligatures: text('ligatures'),
  };
}
