/* image.ts — reads an image and removes its white border (process_image in printlabel.py). */

import { ctx2d } from './canvas';

async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Invalid image "${src}"`));
    img.src = src;
  });
}

export async function processImage(
  src: string,
  resize: number,
  whiteLevel: number,
  targetHeight: number,
): Promise<HTMLCanvasElement | null> {
  const img = await loadImageElement(src);
  const w = img.naturalWidth,
    h = img.naturalHeight;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = ctx2d(cv);
  // Flatten transparency onto white.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, w, h).data;
  let left = w,
    top = h,
    right = 0,
    bottom = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      // Grayscale value (Pillow converts to "L").
      const g = 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0);
      if (g < whiteLevel) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right > left && bottom > top) {
    const cw = right - left + 1;
    const chh = bottom - top + 1;
    const aspect = cw / chh;
    const newWidth = Math.round(targetHeight * aspect);
    const outW = Math.round(newWidth * resize);
    const outH = Math.round(targetHeight * resize);
    const out = document.createElement('canvas');
    out.width = Math.max(1, outW);
    out.height = Math.max(1, outH);
    const octx = ctx2d(out);
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(cv, left, top, cw, chh, 0, 0, out.width, out.height);
    return out;
  }
  return null;
}
