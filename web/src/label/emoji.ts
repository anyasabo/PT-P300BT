/* emoji.ts — finds emoji and draws them as pictures (is_emoji_char, _emoji_raster_to_height,
 * _luminance_mono in printlabel.py). */

import { ctx2d } from './canvas';

const EMOJI_FONT_STACK =
  '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';

export function isEmojiChar(ch: string): boolean {
  if (!ch) return false;
  const cp = ch.codePointAt(0);
  if (cp === undefined) return false;
  if (cp >= 0x1f000 && cp <= 0x1faff) return true;
  if (cp >= 0x2600 && cp <= 0x27bf) return true;
  if (cp >= 0x2b00 && cp <= 0x2bff) return true;
  if (cp === 0xfe0f) return false; // variation selector alone
  if (cp === 0x200d) return false; // ZWJ alone
  if (cp >= 0x2300 && cp <= 0x23ff && cp !== 0x23e9) return true;
  return false;
}

export interface EmojiRaster {
  raster: HTMLCanvasElement | null;
  width: number;
}

export function emojiRasterToHeight(char: string, targetH: number, mono: boolean): EmojiRaster {
  const big = Math.max(32, Math.round(targetH * 2));
  const pad = Math.round(big * 0.6);
  const w = big * 2 + pad * 2;
  const h = big * 2 + pad * 2;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = ctx2d(cv);
  ctx.clearRect(0, 0, w, h);
  ctx.font = `${big}px ${EMOJI_FONT_STACK}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  // mono: force text presentation (monochrome outline) with U+FE0E.
  const glyph = mono ? `${char}\uFE0E` : char;
  ctx.fillStyle = '#000';
  ctx.fillText(glyph, pad, pad + big);
  const b = inkBBox(ctx, w, h);
  if (!b) return { raster: null, width: 0 };
  const [x0, y0, x1, y1] = b;
  const cw = x1 - x0;
  const chh = y1 - y0;
  if (chh <= 0) return { raster: null, width: 0 };
  const newW = Math.max(1, Math.round((cw * targetH) / chh));
  const out = document.createElement('canvas');
  out.width = newW;
  out.height = targetH;
  const octx = ctx2d(out);
  octx.imageSmoothingEnabled = true;
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(cv, x0, y0, cw, chh, 0, 0, newW, targetH);
  return { raster: out, width: newW };
}

// Ink bounding box of a canvas (alpha > 0), or null when empty.
function inkBBox(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): [number, number, number, number] | null {
  const data = ctx.getImageData(0, 0, w, h).data;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if ((data[(y * w + x) * 4 + 3] ?? 0) > 0) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  return [x0, y0, x1 + 1, y1 + 1];
}

// _luminance_mono — in-place B/W derivation from a colour emoji raster.
// Mirrors printlabel._luminance_mono: dark pixels become solid ink, light
// pixels become transparent, and ONLY the mid-luminance antialias ramp keeps
// partial alpha. Pixels outside the emoji shapes (very faint background
// residue with alpha close to 0) are dropped, so the result never shows a
// translucent gray veil on a printer that only has 1-bit dots.
export function luminanceMono(canvas: HTMLCanvasElement, lo = 140.0, hi = 175.0): void {
  if (lo > hi) [lo, hi] = [hi, lo];
  const ctx = ctx2d(canvas);
  const w = canvas.width,
    h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (!a) continue;
    const lum = 0.299 * (d[i] ?? 0) + 0.587 * (d[i + 1] ?? 0) + 0.114 * (d[i + 2] ?? 0);
    if (lum <= lo) {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0; // solid ink (alpha kept)
    } else if (lum >= hi) {
      d[i + 3] = 0; // clear (white label)
    } else {
      const keep = Math.round((a * (hi - lum)) / (hi - lo));
      // Faint antialias residue (keep < 48) would print as a smudge of
      // nearly-invisible dots: drop it like the Python pipeline, whose
      // rasterization step discards pixels below the threshold.
      if (keep < 48) d[i + 3] = 0;
      else {
        d[i] = 0;
        d[i + 1] = 0;
        d[i + 2] = 0;
        d[i + 3] = keep;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}
