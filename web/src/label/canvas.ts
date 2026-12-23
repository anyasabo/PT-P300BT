/* canvas.ts — small helpers for the Canvas 2D API. */

export function ctx2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available');
  return ctx;
}

export function newCanvas(w: number, h: number, bg?: string): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = Math.max(0, Math.round(w));
  cv.height = Math.max(0, Math.round(h));
  if (bg) {
    const ctx = ctx2d(cv);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
  return cv;
}

export function affineScaleX(
  image: HTMLCanvasElement,
  newWidth: number,
  scaleFactor: number,
): HTMLCanvasElement {
  const out = newCanvas(newWidth, image.height, '#fff');
  const ctx = ctx2d(out);
  ctx.drawImage(
    image,
    0,
    0,
    image.width,
    image.height,
    0,
    0,
    image.width / scaleFactor,
    image.height,
  );
  return out;
}
