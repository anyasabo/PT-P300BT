/*
 * settings.ts — all label settings in one table.
 *
 * The type, the defaults, the limits, the form and the args for label.ts come
 * from this table. Each key is the name of the option in printlabel.py.
 */

import type { LabelArgs } from './label';

interface Common {
  label: string;
  /** One sentence that is shown below the field. */
  hint?: string;
}

interface NumberField extends Common {
  type: 'number';
  default: number;
  min: number;
  max: number;
  step: number;
}

interface CheckField extends Common {
  type: 'check';
  default: boolean;
}

interface ColorField extends Common {
  type: 'color';
  default: string;
}

export type Field = NumberField | CheckField | ColorField;

const number = (field: Omit<NumberField, 'type'>): NumberField => ({ type: 'number', ...field });
const check = (field: Omit<CheckField, 'type'>): CheckField => ({ type: 'check', ...field });
const color = (field: Omit<ColorField, 'type'>): ColorField => ({ type: 'color', ...field });

const MAX_MM = 499; // the longest label of the printer

export const FIELDS = {
  // Text and font
  center_text: check({ label: 'Center text', default: false }),
  uniform_font: check({
    label: 'Same letter size on all labels',
    hint: 'Leaves space for tall and low letters, so “acca” and “hug” print at the same size.',
    default: false,
  }),
  mono_emoji: check({ label: 'Emoji as black outlines', default: true }),
  emoji_print_area: check({
    label: 'Emoji at full tape height',
    hint: 'Puts all emoji to the left of the text.',
    default: false,
  }),

  // Text tuning
  font_scale: number({ label: 'Font scale (%)', default: 100, min: 1, max: 500, step: 5 }),
  fixed_font_size: number({
    label: 'Font size (0 = fit the tape)',
    default: 0,
    min: 0,
    max: 1000,
    step: 1,
  }),
  line_spacing: number({ label: 'Line spacing', default: 1.2, min: 0.1, max: 10, step: 0.05 }),
  tab_width: number({ label: 'Tab width (spaces)', default: 8, min: 1, max: 64, step: 1 }),
  text_size: number({
    label: 'Stretch text to (mm, 0 = off)',
    default: 0,
    min: 0,
    max: MAX_MM,
    step: 1,
  }),
  fixed_width: number({
    label: 'Minimum label length (mm, 0 = off)',
    default: 0,
    min: 0,
    max: MAX_MM,
    step: 1,
  }),
  tape_width: number({ label: 'Tape width (mm)', default: 12, min: 3.5, max: 12, step: 0.5 }),
  h_padding: number({ label: 'Space at each end (dots)', default: 5, min: 0, max: 1000, step: 1 }),
  end_margin: number({
    label: 'More space at the end (dots)',
    default: 0,
    min: 0,
    max: 1000,
    step: 1,
  }),
  v_shift: number({ label: 'Move text down (dots)', default: 0, min: -88, max: 88, step: 1 }),
  stroke_width: number({ label: 'Outline width (dots)', default: 0, min: 0, max: 20, step: 1 }),
  stroke_fill: color({ label: 'Outline color (empty = off)', default: '' }),
  fill: color({ label: 'Text color', default: 'black' }),
  threshold: number({
    label: 'Black threshold',
    hint: 'A higher value prints only the darker dots of the text and the images.',
    default: 75,
    min: 0,
    max: 254,
    step: 5,
  }),
  luma_lo: number({
    label: 'Color emoji: black below',
    hint: 'Brightness from 0 to 255. Only for color emoji.',
    default: 140,
    min: 0,
    max: 255,
    step: 5,
  }),
  luma_hi: number({
    label: 'Color emoji: white above',
    hint: 'Brightness from 0 to 255. Only for color emoji.',
    default: 175,
    min: 0,
    max: 255,
    step: 5,
  }),
  unicode: check({
    label: 'Read Unicode escapes',
    hint: 'Changes \\u2192 in the text to →.',
    default: false,
  }),
  lines: check({
    label: 'Show rulers',
    hint: 'The rulers are outside the printed area.',
    default: true,
  }),

  // Images
  resize: number({ label: 'Image scale', default: 1, min: 0.1, max: 10, step: 0.1 }),
  merge_gap: number({
    label: 'Space after image (dots)',
    default: 0,
    min: 0,
    max: 1000,
    step: 1,
  }),
  x_merge: number({
    label: 'Move image right (dots)',
    default: 0,
    min: -1000,
    max: 1000,
    step: 1,
  }),
  y_merge: number({
    label: 'Image distance from top (dots)',
    default: 12,
    min: -88,
    max: 88,
    step: 1,
  }),
  white_level: number({
    label: 'Crop: white level',
    hint: 'Removes the border of an image that is lighter than this value (0 to 255).',
    default: 240,
    min: 0,
    max: 255,
    step: 5,
  }),

  // Printer
  auto_cut: check({
    label: 'Auto cut',
    hint: 'You cut the tape of the PT-P300BT by hand. For it, this prints a mark at the cut.',
    default: false,
  }),
  no_print: check({
    label: 'Test without a print',
    hint: 'Sends the label but not the print command. This uses no tape.',
    default: false,
  }),
  no_feed: check({
    label: 'Do not feed the tape after the print',
    hint: 'The next label then follows with less empty tape.',
    default: false,
  }),
  nocomp: check({ label: 'Send without compression', default: false }),
} satisfies Record<string, Field>;

export type SettingKey = keyof typeof FIELDS;
type Value<F> = F extends NumberField ? number | null : F extends CheckField ? boolean : string;
/** The value of each field. An empty number field is null and uses the default. */
export type Settings = { [K in SettingKey]: Value<(typeof FIELDS)[K]> };

export const SETTING_KEYS = Object.keys(FIELDS) as SettingKey[];

export function defaultSettings(): Settings {
  return Object.fromEntries(SETTING_KEYS.map((k) => [k, FIELDS[k].default])) as Settings;
}

/** The reason why a value is not correct, or null. */
export function fieldProblem(key: SettingKey, value: Settings[SettingKey]): string | null {
  const field: Field = FIELDS[key];
  if (field.type === 'number' && typeof value === 'number') {
    if (!(value >= field.min && value <= field.max)) {
      return `Use a value from ${field.min} to ${field.max}.`;
    }
  }
  if (field.type === 'color' && typeof value === 'string' && value.trim()) {
    // Node has no CSS object. The unit tests do not check colors.
    if (globalThis.CSS?.supports('color', value.trim()) === false)
      return 'Use a CSS color, for example black.';
  }
  return null;
}

/** Reads settings from a store. A key that is not known or not correct gets its default. */
export function readSettings(stored: unknown): Settings {
  const settings = defaultSettings();
  if (typeof stored !== 'object' || stored === null) return settings;
  for (const key of SETTING_KEYS) {
    const value = (stored as Record<string, unknown>)[key];
    const isSameType = typeof value === typeof FIELDS[key].default;
    if (isSameType && fieldProblem(key, value as Settings[SettingKey]) === null) {
      Object.assign(settings, { [key]: value });
    }
  }
  return settings;
}

export interface LabelContent {
  text: string;
  fontname: string;
  ligatures: string;
  /** The URL of each image, from left to right. */
  images: string[];
}

export function toLabelArgs(settings: Settings, content: LabelContent): LabelArgs {
  const num = (
    key: { [K in SettingKey]: Settings[K] extends number | null ? K : never }[SettingKey],
  ) => settings[key] ?? FIELDS[key].default;
  const { center_text, uniform_font, mono_emoji, emoji_print_area, unicode, lines } = settings;
  const { auto_cut, no_print, no_feed, nocomp } = settings;
  const fontScale = num('font_scale');
  return {
    fontname: content.fontname,
    // The Python tools read a line break as the two characters \n.
    text_to_print: content.text ? [content.text.split('\n').join('\\n')] : [],
    ligatures: content.ligatures || null,
    merge: content.images,
    center_text,
    uniform_font,
    mono_emoji,
    emoji_print_area,
    unicode,
    lines,
    auto_cut,
    no_print,
    no_feed,
    nocomp,
    font_scale: fontScale === 100 ? null : fontScale,
    fixed_font_size: num('fixed_font_size') || null,
    text_size: num('text_size') || null,
    fixed_width: num('fixed_width') || null,
    line_spacing: num('line_spacing'),
    tab_width: num('tab_width'),
    tape_width: num('tape_width'),
    h_padding: num('h_padding'),
    end_margin: num('end_margin'),
    v_shift: num('v_shift'),
    stroke_width: num('stroke_width'),
    stroke_fill: settings.stroke_fill.trim() || null,
    fill: settings.fill.trim() || FIELDS.fill.default,
    threshold: num('threshold'),
    luma_lo: num('luma_lo'),
    luma_hi: num('luma_hi'),
    resize: num('resize'),
    merge_gap: num('merge_gap'),
    x_merge: num('x_merge'),
    y_merge: num('y_merge'),
    white_level: num('white_level'),
  };
}
