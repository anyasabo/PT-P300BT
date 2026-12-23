/*
 * ligatures.ts — text with an OpenType feature (the _lig_* functions of printlabel.py).
 *
 * Chrome/Edge shape SVG <text> with HarfBuzz (the same engine uharfbuzz
 * wraps), so `font-feature-settings` reproduces the Python ligature
 * substitution exactly. Measurement is synchronous (getComputedTextLength);
 * rendering is async (SVG -> Image -> canvas) and cached per (text, font).
 */

import { ctx2d } from './canvas';
import { cssFamily, type MixedFont } from './font';

const _SVG_NS = 'http://www.w3.org/2000/svg';
let _svgRoot: SVGSVGElement | null = null;
function _svgAvailable(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof document.createElementNS === 'function' &&
    typeof document.body !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  );
}
function _svgMeasureRoot(): SVGSVGElement {
  if (!_svgRoot) {
    _svgRoot = document.createElementNS(_SVG_NS, 'svg');
    _svgRoot.setAttribute('width', '0');
    _svgRoot.setAttribute('height', '0');
    _svgRoot.style.position = 'absolute';
    _svgRoot.style.left = '-99999px';
    _svgRoot.style.top = '0';
    document.body.appendChild(_svgRoot);
  }
  return _svgRoot;
}

// Raw measurement with an optional feature (feature=null => default shaping).
function svgMeasureRaw(
  text: string,
  family: string,
  size: number,
  feature: string | null,
): number | null {
  if (!text || !_svgAvailable()) return null;
  const root = _svgMeasureRoot();
  const t = document.createElementNS(_SVG_NS, 'text');
  t.setAttribute('font-family', cssFamily(family));
  t.setAttribute('font-size', String(size));
  if (feature) t.style.fontFeatureSettings = `'${feature}' 1`;
  t.textContent = text;
  root.appendChild(t);
  let len = 0;
  try {
    len = t.getComputedTextLength();
  } catch (_e) {
    len = 0;
  }
  root.removeChild(t);
  return len;
}

// Synchronous shaped advance width (Pillow getlength with the feature on).
export function svgMeasure(
  text: string,
  family: string,
  size: number,
  feature: string | null,
): number | null {
  if (!feature) return null;
  return svgMeasureRaw(text, family, size, feature);
}

// Common GSUB feature tags probed to build the dynamic --ligatures list
// (same family of tags printlabel._lig_features() finds in real fonts).
const LIGATURE_PROBE_TAGS = [
  'liga',
  'dlig',
  'clig',
  'calt',
  'rlig',
  'kern',
  'ccmp',
  'unic',
  'hist',
  'smcp',
  'c2sc',
  'pcap',
  'c2pc',
  'onum',
  'pnum',
  'tnum',
  'lnum',
  'frac',
  'afrc',
  'ordn',
  'sinf',
  'sups',
  'numr',
  'dnom',
  'zero',
  'case',
  'salt',
  'ss01',
  'ss02',
  'ss03',
  'ss04',
  'ss05',
  'ss06',
  'ss07',
  'ss08',
  'ss09',
  'ss10',
  'ss11',
  'ss12',
  'ss13',
  'ss14',
  'ss15',
  'ss16',
  'ss17',
  'ss18',
  'ss19',
  'ss20',
  'cv01',
  'cv02',
  'cv03',
  'cv04',
  'cv05',
  'cv06',
  'cv07',
  'cv08',
  'cv09',
  'cv10',
  'swsh',
  'cswh',
  'titl',
  'nalt',
  'jalt',
];

// Dynamic --ligatures list (port of ptgui._refresh_ligature_combo): a tag is
// listed when the font applies it. The probe measures the sample with ONLY
// that feature enabled (all the default-on features like liga/calt are
// explicitly disabled via font-feature-settings 'x' 0), so the difference
// against the untouched sample isolates the tag's own effect. This avoids
// listing tags that exist in the GSUB table but change nothing for the
// sample, while still catching every tag that visibly alters the text.
export function probeLigatureFeatures(family: string, size = 40): string[] {
  if (!_svgAvailable()) return [];
  const sample = 'AVTaw fi ffi fl 0123 --> <= abcdefghij ABCXYZ';
  const base = svgMeasureRaw(sample, family, size, null);
  if (base == null) return [];
  const out: string[] = [];
  for (const tag of LIGATURE_PROBE_TAGS) {
    const w = svgMeasureRaw(sample, family, size, tag);
    if (w != null && Math.abs(w - base) > 0.01) out.push(tag);
  }
  return out;
}

const _XML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

function _escapeXml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => _XML_ESCAPES[c] ?? c);
}

// Async shaped render -> { canvas, pad, baseline } (baseline y inside canvas).
export interface LigatureRender {
  canvas: HTMLCanvasElement;
  pad: number;
  baseline: number;
}

const _ligRenderCache = new Map<string, LigatureRender>();
const _LIG_CACHE_MAX = 256;
function _ligKey(
  text: string,
  family: string,
  size: number,
  feature: string | null,
  fill: string,
  strokeWidth: number,
  strokeFill: string | null,
): string {
  return `${text}\u0000${family}\u0000${size}\u0000${feature}\u0000${fill}\u0000${strokeWidth}\u0000${strokeFill || ''}`;
}
// An SVG picture cannot see the fonts that the page loaded, so it must contain them.
const _embeddedFonts = new Map<string, string>();

/** Makes a loaded font file available to text with a feature. */
export async function embedFont(family: string, file: ArrayBuffer): Promise<void> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([file], { type: 'font/ttf' }));
  });
  _embeddedFonts.set(family, url);
  _ligRenderCache.clear(); // An earlier file can have the same name.
}

function svgRender(
  text: string,
  family: string,
  size: number,
  feature: string | null,
  fill: string,
  strokeWidth: number,
  strokeFill: string | null,
): Promise<LigatureRender | null> {
  if (!_svgAvailable()) return Promise.resolve(null);
  const key = _ligKey(text, family, size, feature, fill, strokeWidth, strokeFill);
  const cached = _ligRenderCache.get(key);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const pad = Math.ceil(size * 0.6) + 4;
    const adv = svgMeasure(text, family, size, feature);
    const w = Math.ceil((adv || size * text.length) + pad * 2);
    const h = Math.ceil(size * 2.2) + pad * 2;
    const baseline = pad + size;
    const stroke =
      strokeWidth > 0 && strokeFill
        ? ` stroke="${_escapeXml(strokeFill)}" stroke-width="${strokeWidth * 2}" stroke-linejoin="round"`
        : '';
    const fontUrl = _embeddedFonts.get(family);
    const fontFace = fontUrl
      ? `<style>@font-face{font-family:${_escapeXml(cssFamily(family))};src:url(${fontUrl})}</style>`
      : '';
    const svg =
      `<svg xmlns="${_SVG_NS}" width="${w}" height="${h}">${fontFace}` +
      `<text x="${pad}" y="${baseline}" font-family="${_escapeXml(cssFamily(family))}" font-size="${size}" ` +
      `fill="${_escapeXml(fill)}"${stroke} style="font-feature-settings:'${feature}' 1">` +
      `${_escapeXml(text)}</text></svg>`;
    const img = new Image();
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      ctx2d(c).drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const entry = { canvas: c, pad, baseline };
      if (_ligRenderCache.size >= _LIG_CACHE_MAX) {
        const oldest = _ligRenderCache.keys().next().value;
        if (oldest !== undefined) _ligRenderCache.delete(oldest);
      }
      _ligRenderCache.set(key, entry);
      resolve(entry);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

/** The picture that preRenderLigatures made, or undefined. */
export function cachedRender(
  text: string,
  family: string,
  size: number,
  feature: string,
  fill: string,
  strokeWidth: number,
  strokeFill: string | null,
): LigatureRender | undefined {
  return _ligRenderCache.get(_ligKey(text, family, size, feature, fill, strokeWidth, strokeFill));
}

// Pre-render every non-emoji chunk so the synchronous draw path can blit them.
export async function preRenderLigatures(
  font: MixedFont,
  text: string,
  feature: string | null,
  fill: string,
  strokeWidth: number,
  strokeFill: string | null,
): Promise<void> {
  if (!feature || !text) return;
  for (const [f, chunk] of font._split(text)) {
    if (f !== null && chunk && !chunk.includes('\n')) {
      await svgRender(
        chunk,
        font.font.family,
        font.font.size,
        feature,
        fill,
        strokeWidth,
        strokeFill,
      );
    }
  }
}

// Advance width using the shaped (ligature-aware) advances; falls back to
// the plain font measurement when shaping is unavailable. Mirrors the way
// _draw_text_mixed advances the pen when --ligatures is active.
export function shapedWidth(font: MixedFont, text: string): number {
  let total = 0;
  for (const [f, chunk] of font._split(text)) {
    if (f === null) {
      for (const ch of chunk) total += font._emojiWidth(ch);
    } else if (font._ligatures && !chunk.includes('\n')) {
      const w = svgMeasure(chunk, font.font.family, font.font.size, font._ligatures);
      total += w != null ? w : f.getlength(chunk);
    } else {
      total += f.getlength(chunk);
    }
  }
  return total;
}
