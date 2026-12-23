/*
 * font.ts — fonts with the measurements of Pillow (_MixedFont in printlabel.py).
 */

import { ctx2d } from './canvas';
import { type EmojiRaster, emojiRasterToHeight, isEmojiChar, luminanceMono } from './emoji';

export type BBox = [number, number, number, number];
type Anchor = 'lt' | 'ls';

interface BBoxOptions {
  anchor?: Anchor | null;
  whole?: boolean;
}

export const UNIFORM_SAMPLE = 'Agiy';

const _measureCanvas = document.createElement('canvas');
const _measureCtx = ctx2d(_measureCanvas);

export function fontString(family: string, size: number): string {
  return `${size}px ${family}`;
}

// CSS-safe font family: installed fonts can have names that are not valid
// unquoted (e.g. "Foo 3D"), and an invalid ctx.font is silently ignored.
export function cssFamily(family: string): string {
  return `'${family.replace(/'/g, '')}'`;
}

export class WebFont {
  family: string;
  size: number;
  path: string;

  constructor(family: string, size: number) {
    this.family = family;
    this.size = size;
    this.path = family; // used as a cache key by callers
  }

  _ctx(): CanvasRenderingContext2D {
    _measureCtx.font = fontString(cssFamily(this.family), this.size);
    return _measureCtx;
  }

  // Advance width (Pillow getlength).
  getlength(text: string): number {
    if (!text) return 0;
    const ctx = this._ctx();
    return ctx.measureText(text).width;
  }

  // Bounding box, mirroring Pillow's anchor semantics exactly.
  // Verified against Pillow: with anchor "lt"/"ls" the x2 coordinate is the
  // PEN ADVANCE (e.g. 'ciao'@87 -> (0,0,159,64) with getlength 159.0;
  // 'W.,'@87 -> x2 130 with getlength 129.9), not the ink extent. Using the
  // advance keeps the right padding identical to the Python app.
  getbbox(text: string, opts: BBoxOptions = {}): BBox {
    const anchor = opts.anchor || null;
    if (!text) return [0, 0, 0, 0];
    const ctx = this._ctx();
    const m = ctx.measureText(text);
    // opts.whole gives whole dots, like Pillow. With a fractional ascent the
    // browser snaps the baseline, so the tops of round letters can land one
    // row above the printable band.
    const dots = (v: number) => (opts.whole ? Math.ceil(v - 0.05) : v);
    const ascent = dots(m.actualBoundingBoxAscent || 0);
    const descent = dots(m.actualBoundingBoxDescent || 0);
    const left = m.actualBoundingBoxLeft || 0;
    const adv = m.width;
    if (anchor === 'lt') {
      // Top of the ink at y=0; width = pen advance (Pillow semantics).
      return [0, 0, adv, ascent + descent];
    }
    if (anchor === 'ls') {
      // Baseline-left: top is negative ascent; x2 = advance, y2 = descent.
      return [left, -ascent, adv, descent];
    }
    return [left, -ascent, adv, descent];
  }

  // Font metrics (ascent, descent) — approximated from a tall sample.
  getmetrics(): [ascent: number, descent: number] {
    const ctx = this._ctx();
    const m = ctx.measureText('Mg');
    return [m.actualBoundingBoxAscent || this.size, m.actualBoundingBoxDescent || 0];
  }
}

export interface MixedFontOptions {
  uniform?: boolean;
  mono?: boolean;
  lumaLo?: number | null;
  lumaHi?: number | null;
  ligatures?: string | null;
}

export class MixedFont {
  font: WebFont;
  size: number;
  _uniform: boolean;
  _mono: boolean;
  _lumaLo: number;
  _lumaHi: number;
  _emojiTargetH: number | null;
  _emojiBand: boolean;
  _emojiBandY: number;
  _emojiCache: Map<string, EmojiRaster>;
  _path: string;
  _ligatures: string | null;

  constructor(family: string, size: number, opts: MixedFontOptions = {}) {
    this.font = new WebFont(family, size);
    this.size = size;
    this._uniform = !!opts.uniform;
    this._mono = opts.mono !== false;
    this._lumaLo = opts.lumaLo != null ? opts.lumaLo : 140.0;
    this._lumaHi = opts.lumaHi != null ? opts.lumaHi : 175.0;
    this._emojiTargetH = null;
    this._emojiBand = false;
    this._emojiBandY = 0;
    this._emojiCache = new Map();
    this._path = family;
    this._ligatures = opts.ligatures || null;
  }

  isEmoji(ch: string): boolean {
    return isEmojiChar(ch);
  }

  _split(text: string): [font: WebFont | null, chunk: string][] {
    const chunks: [WebFont | null, string][] = [];
    let buf = '';
    for (const ch of text) {
      if (this.isEmoji(ch)) {
        if (buf) {
          chunks.push([this.font, buf]);
          buf = '';
        }
        chunks.push([null, ch]);
      } else {
        buf += ch;
      }
    }
    if (buf) chunks.push([this.font, buf]);
    return chunks;
  }

  _emojiWidth(ch: string): number {
    if (this._emojiBand) return this.font.getlength(' ');
    if (this._emojiTargetH) {
      const { width } = this._raster(ch);
      return width;
    }
    return Math.max(1, Math.round(this.font.getlength('M')));
  }

  _raster(ch: string): EmojiRaster {
    const key = `${ch}|${this._emojiTargetH}|${this._mono}`;
    const cached = this._emojiCache.get(key);
    if (cached) return cached;
    const { raster, width } = emojiRasterToHeight(ch, this._emojiTargetH || 32, this._mono);
    if (raster && !this._mono) {
      luminanceMono(raster, this._lumaLo, this._lumaHi);
    }
    const entry = { raster, width };
    this._emojiCache.set(key, entry);
    return entry;
  }

  setEmojiLineHeight(lineHeight: number): void {
    this._emojiTargetH = Math.max(4, Math.round(lineHeight));
    this._emojiBand = false;
    this._emojiCache.clear();
  }

  setEmojiBand(bandY: number): void {
    this._emojiTargetH = 64;
    this._emojiBand = true;
    this._emojiBandY = Math.round(bandY);
    this._emojiCache.clear();
  }

  bandWidth(text: string): number {
    if (!this._emojiBand) return 0;
    let total = 0;
    for (const ch of text) {
      if (this.isEmoji(ch)) total += this._raster(ch).width;
    }
    return total;
  }

  _cleanText(text: string): string {
    let out = '';
    for (const ch of text) out += this.isEmoji(ch) ? ' ' : ch;
    return out;
  }

  getlength(text: string): number {
    let total = 0;
    for (const [font, chunk] of this._split(text)) {
      if (font === null) {
        for (const ch of chunk) total += this._emojiWidth(ch);
      } else {
        total += font.getlength(chunk);
      }
    }
    return total;
  }

  getbbox(text: string, opts: BBoxOptions = {}): BBox {
    const { whole } = opts;
    const anchor = opts.anchor || null;
    if (!text) return [0, 0, 0, 0];
    const hasEmojiTarget = this._emojiTargetH !== null;
    let clean = this._cleanText(text);
    if (!clean.trim()) clean = 'Ag';
    const hasEmoji = [...text].some((c) => this.isEmoji(c));

    if (this._uniform && clean.trim()) {
      const hB = this.font.getbbox(UNIFORM_SAMPLE, { anchor, whole });
      const wB = this.font.getbbox(clean, { anchor, whole });
      if (hasEmojiTarget && hasEmoji && !this._emojiBand) {
        const w = Math.round(this.getlength(text));
        if (anchor === 'lt') return [0, 0, w, hB[3] - hB[1]];
        return [wB[0], hB[1], wB[0] + w, hB[3]];
      }
      if (anchor === 'lt') return [wB[0], hB[1], wB[2], hB[3] - hB[1]];
      return [wB[0], hB[1], wB[2], hB[3]];
    }

    const b = this.font.getbbox(clean, { anchor, whole });
    if (hasEmojiTarget && hasEmoji && !this._emojiBand) {
      const w = Math.round(this.getlength(text));
      if (anchor === 'lt') return [0, 0, w, b[3] - b[1]];
      return [b[0], b[1], b[0] + w, b[3]];
    }
    return b;
  }

  getmetrics(): [ascent: number, descent: number] {
    return this.font.getmetrics();
  }
}
