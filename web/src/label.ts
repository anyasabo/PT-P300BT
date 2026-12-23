/*
 * label.ts — builds the label image and the raster for the printer.
 *
 * A port of build_label() and rasterize_label() in printlabel.py. The parity
 * tests compare the two rasters. The measurements follow getbbox and getlength
 * of Pillow, so the auto-fit finds the same font size.
 */

import { affineScaleX, ctx2d, newCanvas } from './label/canvas';
import { MixedFont } from './label/font';
import { processImage } from './label/image';
import { preRenderLigatures, shapedWidth } from './label/ligatures';
import {
  calculateMultilineDimensions,
  decodeUnicodeEscapes,
  drawMultilineText,
  drawTextMixed,
  expandTabs,
} from './label/text';

// The label options: the GUI's args namespace, mirrors ptgui._make_args.
export interface LabelArgs {
  fixed_width: number | null;
  fixed_font_size: number | null;
  fontname: string;
  text_to_print: string[];
  unicode: boolean;
  lines: boolean;
  merge: string[];
  resize: number;
  x_merge: number;
  y_merge: number;
  merge_gap: number;
  no_print: boolean;
  no_feed: boolean;
  auto_cut: boolean;
  end_margin: number;
  nocomp: boolean;
  fill: string;
  stroke_fill: string | null;
  stroke_width: number;
  text_size: number | null;
  font_scale: number | null;
  h_padding: number;
  v_shift: number;
  line_spacing: number;
  center_text: boolean;
  tape_width: number;
  emoji_print_area: boolean;
  uniform_font: boolean;
  ligatures: string | null;
  mono_emoji: boolean;
  luma_lo: number;
  luma_hi: number;
  tab_width: number;
  white_level: number;
  threshold: number;
}

export const MM_PER_DOT = 0.149;
export const HEIGHT_OF_THE_TAPE = 86;
export const HEIGHT_OF_THE_IMAGE = 88;
// The auto-fit stops here. A full stop needs 344 to be as high as the printable
// area, and text with no ink, for example a zero-width space, never gets there.
const MAX_FONT_SIZE = 1000;
const MAX_LINE_SPACING = 10;

// The size and the measurements of the text on the label.
interface Block {
  width: number;
  height: number;
  /** The height of one line, for the emoji. */
  lineHeight: number;
}

interface Fit extends Block {
  fontSize: number;
  lineSpacing: number;
}

type MakeFont = (size: number) => MixedFont;

// One line and more lines round in different places. Python does the same, and
// the parity tests need it.
function measureText(lines: string[], isBlock: boolean, font: MixedFont, spacing: number): Block {
  if (isBlock) {
    const { width, height, lineHeights } = calculateMultilineDimensions(lines, font, spacing);
    return { width, height, lineHeight: lineHeights[0] ?? 0 };
  }
  const [, , width, height] = font.getbbox(lines[0] ?? '', { anchor: 'lt', whole: true });
  return { width, height, lineHeight: height };
}

// Finds the largest font that is not higher than the printed area.
function fitText(
  measure: (font: MixedFont, spacing: number) => Block,
  makeFont: MakeFont,
  targetHeight: number,
  lineSpacing: number,
  isBlock: boolean,
): Fit {
  for (let fontSize = 1; fontSize <= MAX_FONT_SIZE; fontSize++) {
    const font = makeFont(fontSize);
    const block = measure(font, lineSpacing);
    if (block.height === targetHeight) return { ...block, fontSize, lineSpacing };
    if (block.height < targetHeight) continue;

    // Too high. Lines can go a maximum of 10% nearer to each other.
    if (isBlock) {
      for (let spacing = lineSpacing; spacing > lineSpacing * 0.9; ) {
        spacing -= 0.01;
        const closer = measure(font, spacing);
        if (closer.height === targetHeight) return { ...closer, fontSize, lineSpacing: spacing };
      }
    }
    const smaller = fontSize - 1;
    return { ...measure(makeFont(smaller), lineSpacing), fontSize: smaller, lineSpacing };
  }
  throw new Error('The text has no visible characters.');
}

function readText(args: LabelArgs): string {
  let text = args.text_to_print.join(' ');
  if (text && args.unicode) text = decodeUnicodeEscapes(text);
  const tabWidth = Math.max(1, Math.trunc(args.tab_width) || 8);
  return text.includes('\t') ? expandTabs(text, tabWidth) : text;
}

async function drawText(
  text: string,
  args: LabelArgs,
  printableHeight: number,
  printBorder: number,
): Promise<HTMLCanvasElement> {
  const isBlock = text.includes('\\n');
  const lines = isBlock ? text.replaceAll('\\n', '\n').split('\n') : [text];
  const makeFont: MakeFont = (size) =>
    new MixedFont(args.fontname || 'Arial', size, {
      uniform: args.uniform_font,
      mono: args.mono_emoji,
      lumaLo: args.luma_lo,
      lumaHi: args.luma_hi,
      ligatures: args.ligatures,
    });
  const measure = (font: MixedFont, spacing: number) => measureText(lines, isBlock, font, spacing);

  const fixed = args.fixed_font_size;
  const fit = fixed
    ? {
        ...measure(makeFont(fixed), args.line_spacing),
        fontSize: fixed,
        lineSpacing: args.line_spacing,
      }
    : fitText(measure, makeFont, printableHeight, args.line_spacing, isBlock);
  const { lineSpacing } = fit;

  const scale = args.font_scale;
  const font = makeFont(scale ? Math.round(fit.fontSize * (scale / 100)) : fit.fontSize);
  if (args.emoji_print_area) {
    font.setEmojiBand(printBorder);
  } else {
    // One scaled line keeps emoji at the height before the scale, as Python does.
    font.setEmojiLineHeight(isBlock ? measure(font, lineSpacing).lineHeight : fit.lineHeight);
  }
  const { width: textWidth, height: textHeight } = measure(font, lineSpacing);
  const top = scale ? printBorder + Math.floor((printableHeight - textHeight) / 2) : printBorder;

  // With a font feature the text can be wider than its measurement.
  const drawnWidth = args.ligatures
    ? Math.max(textWidth, ...lines.map((line) => shapedWidth(font, line)))
    : textWidth;
  // The emoji strip is to the left of the text, if the emoji have the full tape height.
  const stripWidth = Math.max(0, ...lines.map((line) => font.bandWidth(line)));
  const image = newCanvas(
    stripWidth + drawnWidth + args.h_padding * 2 + 1 + args.end_margin,
    HEIGHT_OF_THE_IMAGE,
    '#fff',
  );
  const ctx = ctx2d(image);
  if (stripWidth) {
    let x = args.h_padding;
    for (const ch of lines.join('')) {
      if (!font.isEmoji(ch)) continue;
      const { raster, width } = font._raster(ch);
      if (raster) ctx.drawImage(raster, Math.round(x), Math.round(printBorder + args.v_shift));
      x += width;
    }
  }

  const left = args.h_padding + stripWidth;
  const ink = { fill: args.fill, strokeWidth: args.stroke_width, strokeFill: args.stroke_fill };
  for (const line of lines) {
    await preRenderLigatures(font, line, args.ligatures, ink.fill, ink.strokeWidth, ink.strokeFill);
  }
  if (isBlock) {
    drawMultilineText(ctx, lines, left, top + args.v_shift, font, {
      ...ink,
      lineSpacing,
      centerText: args.center_text,
      imageWidth: image.width,
    });
  } else {
    drawTextMixed(ctx, [left, top + args.v_shift], text, font, { ...ink, whole: true });
  }

  if (!args.text_size) return image;
  const stretched = Math.round(args.text_size / MM_PER_DOT) - args.h_padding - args.end_margin;
  return affineScaleX(image, stretched + args.end_margin + args.h_padding, textWidth / stretched);
}

// Puts the images to the left of the text, in the order of the list.
async function addImages(
  text: HTMLCanvasElement | null,
  args: LabelArgs,
  printableHeight: number,
): Promise<HTMLCanvasElement | null> {
  let label = text;
  for (const src of args.merge.toReversed()) {
    const picture = await processImage(src, args.resize, args.white_level, printableHeight);
    if (!picture) {
      throw new Error(
        `This image has nothing to print: ${src}. It needs a part of more than 1 dot that is darker than the white level.`,
      );
    }
    const right = picture.width + (label ? args.merge_gap : 0);
    const joined = newCanvas(right + (label?.width ?? 0), HEIGHT_OF_THE_IMAGE, '#fff');
    const ctx = ctx2d(joined);
    ctx.drawImage(picture, args.x_merge, args.y_merge);
    if (label) ctx.drawImage(label, right, 0);
    label = joined;
  }
  return label;
}

function padToWidth(image: HTMLCanvasElement, width: number, center: boolean): HTMLCanvasElement {
  if (image.width >= width) return image;
  const padded = newCanvas(width, image.height, '#fff');
  ctx2d(padded).drawImage(image, center ? Math.floor((width - image.width) / 2) : 0, 0);
  return padded;
}

export async function buildLabel(args: LabelArgs): Promise<HTMLCanvasElement> {
  if (!(args.line_spacing > 0 && args.line_spacing <= MAX_LINE_SPACING)) {
    throw new Error(`The line spacing must be more than 0 and not more than ${MAX_LINE_SPACING}.`);
  }
  const tapeMm = Math.max(3.5, Math.min(12, args.tape_width || 12));
  const printableHeight = Math.round((64 * tapeMm) / 12);
  const printBorder = (HEIGHT_OF_THE_IMAGE - printableHeight) / 2;

  const text = readText(args);
  let image = text ? await drawText(text, args, printableHeight, printBorder) : null;
  image = await addImages(image, args, printableHeight);
  if (!image?.width) throw new Error('The label is empty.');
  if (args.fixed_width) {
    image = padToWidth(image, Math.round(args.fixed_width / MM_PER_DOT), args.center_text);
  }
  if (args.lines) drawRulers(ctx2d(image), image, printBorder);
  return image;
}

function drawRulers(
  ctx: CanvasRenderingContext2D,
  image: HTMLCanvasElement,
  printBorder: number,
): void {
  ctx.save();
  ctx.font = '10px sans-serif';
  ctx.fillStyle = 'magenta';
  ctx.textBaseline = 'top';
  ctx.fillText('in', 0, 1);
  let x = -1,
    i = 0;
  while (x < image.width) {
    if (x > 0) {
      ctx.fillRect(Math.round(x), printBorder - (i % 4 ? 4 : 9), 2, (i % 4 ? 4 : 9) - 2);
    }
    x += 43.18;
    i++;
  }
  ctx.fillText('cm', 0, 76);
  x = -1;
  i = 0;
  while (x < image.width) {
    if (x > 0) {
      const len = i % 10 ? 5 : 9;
      ctx.fillRect(Math.round(x), HEIGHT_OF_THE_IMAGE - printBorder + 1, 2, len);
    }
    x += 68;
    i++;
  }
  ctx.fillStyle = 'red';
  for (let xx = 0; xx < image.width; xx += 5) {
    ctx.fillRect(xx, printBorder - 1, 1, 1);
    ctx.fillRect(xx, HEIGHT_OF_THE_IMAGE - printBorder, 1, 1);
  }
  const tapeBorder = Math.floor((HEIGHT_OF_THE_IMAGE - HEIGHT_OF_THE_TAPE) / 2);
  if (tapeBorder > 0) {
    ctx.fillStyle = 'cyan';
    ctx.fillRect(0, tapeBorder - 1, image.width, 1);
    ctx.fillRect(0, HEIGHT_OF_THE_IMAGE - tapeBorder, image.width, 1);
  }
  ctx.restore();
}

export function rasterizeLabel(
  image: HTMLCanvasElement,
  args: Pick<LabelArgs, 'threshold'>,
): HTMLCanvasElement {
  const w = image.width,
    h = image.height;
  // Pillow's rotate(-90, expand=True) followed by ImageOps.mirror() is
  // exactly a TRANSPOSITION: final(col, row) = src(row, col) — the raster
  // row is the label column and the raster column is the label row.
  // (Verified against printlabel.rasterize_label with synthetic patterns.)
  // Doing it as a pure pixel transpose (instead of canvas transforms)
  // keeps the output bit-exact with the Python pipeline: PIL pads with 0
  // and binarizes with v = (255 - g) > threshold ? 255 : 0, so the INK
  // ends up as the bright (255) pixels and the pad/background as 0.
  const src = ctx2d(image).getImageData(0, 0, w, h).data;
  const threshold = args.threshold;
  const x0 = Math.floor((128 - h) / 2); // content starts here (h = raster width)
  const padded = newCanvas(128, w); // no fill: PIL Image.new('1') pads with 0
  const pctx = ctx2d(padded);
  const out = pctx.createImageData(128, w);
  const d = out.data;
  for (let ry = 0; ry < w; ry++) {
    // raster row = label column
    for (let rx = 0; rx < h; rx++) {
      // raster col = label row
      const si = (rx * w + ry) * 4; // src(row=rx, col=ry)
      const g = 0.299 * (src[si] ?? 0) + 0.587 * (src[si + 1] ?? 0) + 0.114 * (src[si + 2] ?? 0);
      const v = 255 - g > threshold ? 255 : 0;
      const di = (ry * 128 + x0 + rx) * 4;
      d[di] = d[di + 1] = d[di + 2] = v;
      d[di + 3] = 255;
    }
  }
  pctx.putImageData(out, 0, 0);
  return padded;
}
