/*
 * zoom.ts — the scale of the preview, in CSS pixels for each dot.
 *
 * Dots are sharp only if each one covers a whole number of screen pixels, so
 * from one screen pixel up, the scale is a multiple of that.
 */

import { MM_PER_DOT } from './label';

const CSS_PX_PER_MM = 96 / 25.4;
/** The label has the size that it has on the tape. */
export const TRUE_SIZE = MM_PER_DOT * CSS_PX_PER_MM;

const MIN_SCALE = 0.1;
const MAX_SCALE = 8;
const MAX_FIT_SCALE = 2;

export function fitScale(dots: number, availablePx: number, pixelRatio: number): number {
  const pixels = Math.min(availablePx / dots, MAX_FIT_SCALE) * pixelRatio;
  return Math.max(MIN_SCALE, (pixels >= 1 ? Math.floor(pixels) : pixels) / pixelRatio);
}

// scale * pixelRatio has a rounding error, so compare with a tolerance.
const TOLERANCE = 1e-6;

export function zoomIn(scale: number, pixelRatio: number): number {
  const pixels = scale * pixelRatio + TOLERANCE;
  const next = pixels >= 1 ? Math.floor(pixels) + 1 : Math.min(pixels * 1.25, 1);
  return Math.min(MAX_SCALE, next / pixelRatio);
}

export function zoomOut(scale: number, pixelRatio: number): number {
  const pixels = scale * pixelRatio - TOLERANCE;
  const next = pixels > 1 ? Math.ceil(pixels) - 1 : pixels / 1.25;
  return Math.max(MIN_SCALE, next / pixelRatio);
}
