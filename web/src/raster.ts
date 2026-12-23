/*
 * raster.ts — from the label image to the bytes for the printer, and its limits.
 */

import { buildLabel, HEIGHT_OF_THE_IMAGE, type LabelArgs, rasterizeLabel } from './label';
import { ctx2d } from './label/canvas';

// The printer accepts a job over the limit but does not print it correctly.
export const MAX_RASTER_LINES = 3536; // 499 mm at 180 DPI

// The print head has 64 dots in the center of the 128 dots of the raster.
const HEAD_DOTS = 64;

export interface Label {
  image: HTMLCanvasElement;
  /** 128 dots wide. The height is the length of the label. */
  raster: HTMLCanvasElement;
  args: LabelArgs;
}

export async function makeLabel(args: LabelArgs): Promise<Label> {
  const image = await buildLabel(args);
  return { image, raster: rasterizeLabel(image, args), args };
}

export function lengthProblem({ raster, args }: Label): string | null {
  if (raster.height <= MAX_RASTER_LINES) return null;
  const advice =
    args.merge.length > 1
      ? 'All images join into one label. Turn on “Print each image as its own label”, or remove an image.'
      : 'Split it into shorter labels.';
  return (
    `The label is too long: ${raster.height} lines. ` +
    `The printer limit is ${MAX_RASTER_LINES} lines (499 mm). ${advice}`
  );
}

/**
 * The label image with the dots that the printer makes: black or white in the
 * printed area. The rulers are outside that area and keep their colors.
 */
export function printedDots({ image, raster }: Label): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = image.width;
  out.height = image.height;
  const ctx = ctx2d(out);
  ctx.drawImage(image, 0, 0);
  const picture = ctx.getImageData(0, 0, out.width, out.height);
  const dots = ctx2d(raster).getImageData(0, 0, raster.width, raster.height).data;
  // rasterizeLabel() swaps the axes and puts the label in the center of 128 dots.
  const offset = Math.floor((raster.width - HEIGHT_OF_THE_IMAGE) / 2);
  const headStart = (raster.width - HEAD_DOTS) / 2 - offset;
  for (let y = headStart; y < headStart + HEAD_DOTS; y++) {
    for (let x = 0; x < out.width; x++) {
      const ink = dots[(x * raster.width + offset + y) * 4] === 255;
      const i = (y * out.width + x) * 4;
      picture.data.fill(ink ? 0 : 255, i, i + 3);
      picture.data[i + 3] = 255;
    }
  }
  ctx.putImageData(picture, 0, 0);
  return out;
}

// Convert the padded 1-bit canvas to the raw 16-bytes-per-line raster.
export function imageDataToBytes(canvas: HTMLCanvasElement): Uint8Array {
  const w = canvas.width,
    h = canvas.height;
  const ctx = ctx2d(canvas);
  const img = ctx.getImageData(0, 0, w, h).data;
  const bytesPerLine = w / 8;
  const out = new Uint8Array(bytesPerLine * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      // rasterizeLabel() outputs the INK as bright pixels (255): it applies
      // invert+threshold, so text -> 255 and background -> 0, exactly like
      // the Python '1'-mode raster where a 255 pixel packs to bit 1.
      // Setting the bit for the BRIGHT pixel keeps the byte stream identical
      // to printlabel.rasterize_label().tobytes() (mapping the dark pixel
      // instead inverted the print: white text on a black label).
      const ink = (img[i] ?? 0) >= 128 ? 1 : 0;
      const o = y * bytesPerLine + (x >> 3);
      if (ink) out[o] = (out[o] ?? 0) | (0x80 >> (x & 7));
    }
  }
  return out;
}
