/*
 * text.ts — measures and draws text (calculate_multiline_dimensions, draw_multiline_text and
 * _draw_text_mixed in printlabel.py).
 */

import { cssFamily, fontString, MixedFont, UNIFORM_SAMPLE, type WebFont } from './font';
import { cachedRender, svgMeasure } from './ligatures';

type Point = [x: number, y: number];

export function calculateMultilineDimensions(
  lines: string[],
  font: MixedFont,
  lineSpacing: number,
): { width: number; height: number; lineHeights: number[] } {
  let maxWidth = 0;
  const lineHeights: number[] = [];
  const sampleB = font.getbbox(lines.join(''), { anchor: 'lt' });
  const baseLineHeight = sampleB[3] - sampleB[1];
  const lineSpacingPixels = baseLineHeight * lineSpacing;
  const n = lines.length;
  for (const line of lines) {
    const b = font.getbbox(line, { anchor: 'lt' });
    maxWidth = Math.max(maxWidth, b[2] - b[0]);
    lineHeights.push(baseLineHeight);
  }
  let totalHeight = 0;
  for (let i = 0; i < n; i++) {
    totalHeight += baseLineHeight;
    if (n > 1 && i < n - 1) totalHeight += lineSpacingPixels - baseLineHeight;
  }
  return { width: maxWidth, height: Math.round(totalHeight), lineHeights };
}

export interface DrawTextOptions {
  fill?: string;
  strokeWidth?: number;
  strokeFill?: string | null;
  whole?: boolean;
}

export function drawTextMixed(
  ctx: CanvasRenderingContext2D,
  xy: Point,
  text: string,
  font: MixedFont | WebFont,
  opts: DrawTextOptions = {},
): void {
  const fill = opts.fill || '#000';
  const strokeWidth = opts.strokeWidth || 0;
  const strokeFill = opts.strokeFill || null;
  const whole = opts.whole || false;
  if (!text) return;
  if (!(font instanceof MixedFont)) {
    drawPlain(ctx, xy, text, font, fill, strokeWidth, strokeFill);
    return;
  }
  let [x0, y0] = xy;
  const clean = font._cleanText(text);

  if (font._emojiBand) {
    if (clean.trim()) {
      const asc = -font.font.getbbox(clean, { anchor: 'ls', whole })[1];
      drawPlain(ctx, [x0, y0 + asc], clean, font.font, fill, strokeWidth, strokeFill, 'alphabetic');
    }
    return;
  }

  let asc: number;
  if (font._uniform) {
    asc = -font.font.getbbox(UNIFORM_SAMPLE, { anchor: 'ls', whole })[1];
  } else {
    asc = clean.trim()
      ? -font.font.getbbox(clean, { anchor: 'ls', whole })[1]
      : font.font.getmetrics()[0];
  }
  const baseline = y0 + asc;

  for (const [fontUsed, chunk] of font._split(text)) {
    if (fontUsed === null) {
      for (const ch of chunk) {
        const { raster, width } = font._raster(ch);
        if (raster) ctx.drawImage(raster, Math.round(x0), Math.round(y0));
        x0 += width;
      }
    } else if (!chunk.includes('\n')) {
      let drawn = false;
      if (font._ligatures) {
        const entry = cachedRender(
          chunk,
          fontUsed.family,
          fontUsed.size,
          font._ligatures,
          fill,
          strokeWidth,
          strokeFill,
        );
        if (entry) {
          ctx.drawImage(
            entry.canvas,
            Math.round(x0 - entry.pad),
            Math.round(baseline - entry.baseline),
          );
          const adv = svgMeasure(chunk, fontUsed.family, fontUsed.size, font._ligatures);
          x0 += adv != null ? adv : fontUsed.getlength(chunk);
          drawn = true;
        }
      }
      if (!drawn) {
        drawPlain(
          ctx,
          [x0, baseline],
          chunk,
          fontUsed,
          fill,
          strokeWidth,
          strokeFill,
          'alphabetic',
        );
        x0 += fontUsed.getlength(chunk);
      }
    } else {
      let bl = baseline;
      for (const ln of chunk.split('\n')) {
        if (ln) {
          drawPlain(ctx, [x0, bl], ln, fontUsed, fill, strokeWidth, strokeFill, 'alphabetic');
          x0 += fontUsed.getlength(ln);
        }
        bl += fontUsed.getlength('A');
      }
    }
  }
}

function drawPlain(
  ctx: CanvasRenderingContext2D,
  xy: Point,
  text: string,
  font: WebFont,
  fill: string,
  strokeWidth: number,
  strokeFill: string | null,
  baseline?: CanvasTextBaseline,
): void {
  ctx.save();
  ctx.font = fontString(cssFamily(font.family), font.size);
  ctx.textBaseline = baseline || 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = fill;
  if (strokeWidth > 0 && strokeFill) {
    ctx.lineWidth = strokeWidth * 2;
    ctx.strokeStyle = strokeFill;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, xy[0], xy[1]);
  }
  ctx.fillText(text, xy[0], xy[1]);
  ctx.restore();
}

export interface MultilineOptions {
  fill: string;
  strokeWidth: number;
  strokeFill: string | null;
  lineSpacing: number;
  centerText: boolean;
  imageWidth: number;
}

export function drawMultilineText(
  ctx: CanvasRenderingContext2D,
  textLines: string[],
  x: number,
  y: number,
  font: MixedFont,
  opts: MultilineOptions,
): void {
  if (!textLines.length) return;
  const sampleB = font.getbbox(textLines.join(''), { anchor: 'lt' });
  const baseLineHeight = sampleB[3];
  const lineSpacingPixels = baseLineHeight * opts.lineSpacing;
  let currentY = y;
  for (const line of textLines) {
    if (line.trim()) {
      let xPos = x;
      if (opts.centerText) {
        const b = font.getbbox(line, { anchor: 'lt' });
        const lineWidth = b[2] - b[0];
        xPos = Math.floor((opts.imageWidth - lineWidth) / 2);
      }
      drawTextMixed(ctx, [xPos, currentY], line, font, {
        fill: opts.fill,
        strokeWidth: opts.strokeWidth,
        strokeFill: opts.strokeFill,
      });
    }
    currentY += lineSpacingPixels;
  }
}

export function expandTabs(text: string, tabW: number): string {
  // Mirror Python str.expandtabs: advance to the next multiple of tabW.
  let out = '';
  let col = 0;
  for (const ch of text) {
    if (ch === '\t') {
      const spaces = tabW - (col % tabW);
      out += ' '.repeat(spaces);
      col += spaces;
    } else if (ch === '\n') {
      out += ch;
      col = 0;
    } else {
      out += ch;
      col++;
    }
  }
  return out;
}

export function decodeUnicodeEscapes(text: string): string {
  // Mirror Python's str.encode().decode('unicode_escape'): handle \uXXXX,
  // \UXXXXXXXX, \xXX and the common single-character escapes.
  const simple: Record<string, string> = {
    n: '\n',
    t: '\t',
    r: '\r',
    '\\': '\\',
    "'": "'",
    '"': '"',
    a: '\x07',
    b: '\b',
    f: '\f',
    v: '\v',
    0: '\0',
  };
  return text.replace(
    /\\(u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|x[0-9a-fA-F]{2}|.)/g,
    (m, esc: string) => {
      const kind = esc[0];
      if (kind === 'u') return String.fromCharCode(parseInt(esc.slice(1), 16));
      if (kind === 'U') return String.fromCodePoint(parseInt(esc.slice(1), 16));
      if (kind === 'x') return String.fromCharCode(parseInt(esc.slice(1), 16));
      return simple[esc] ?? m;
    },
  );
}
