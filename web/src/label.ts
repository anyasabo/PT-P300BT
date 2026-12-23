/*
 * label.ts — faithful TypeScript port of printlabel.py's label builder.
 *
 * Ports the algorithms 1:1:
 *   - build_label()            (auto-fit loop, multiline, emoji, merge, rulers)
 *   - rasterize_label()        (rotate/invert/mirror + threshold + 128px pad)
 *   - process_image()          (white-crop + aspect resize)
 *   - calculate_multiline_dimensions() / draw_multiline_text()
 *   - _draw_text_mixed() / _MixedFont (emoji raster overlay)
 *   - _emoji_raster_to_height() / _luminance_mono() / is_emoji_char()
 *
 * Rendering uses the Canvas 2D API (FontFace / system fonts). Measurements
 * mirror Pillow's getbbox/getlength semantics so the auto-fit converges to
 * the same font size and the preview matches the printed tape.
 */

// The label options: the GUI's args namespace, mirrors ptgui._make_args.
export interface LabelArgs {
  comport: string;
  fixed_width: number | null;
  fixed_font_size: number | null;
  fontname: string;
  text_to_print: string[];
  unicode: boolean;
  lines: boolean;
  image: string | null;
  merge: string[];
  resize: number;
  x_merge: number;
  y_merge: number;
  merge_gap: number;
  no_print: boolean;
  no_feed: boolean;
  auto_cut: boolean;
  end_margin: number;
  raw: boolean;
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

export type BBox = [number, number, number, number];
type Point = [x: number, y: number];
type Anchor = 'lt' | 'ls';

interface BBoxOptions {
  anchor?: Anchor | null;
  whole?: boolean;
}

// ---------------------------------------------------------------------------
// Constants (printlabel.py)
// ---------------------------------------------------------------------------
export const MM_PER_DOT = 0.149;
export const HEIGHT_OF_THE_TAPE = 86;
export const HEIGHT_OF_THE_IMAGE = 88;
// The auto-fit stops here. A full stop needs 344 to be as high as the printable
// area, and text with no ink, for example a zero-width space, never gets there.
const MAX_FONT_SIZE = 1000;
const MAX_LINE_SPACING = 10;
const UNIFORM_SAMPLE = 'Agiy';
const EMOJI_FONT_STACK =
  '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';

// ---------------------------------------------------------------------------
// Emoji detection (is_emoji_char)
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Measurement canvas (shared)
// ---------------------------------------------------------------------------
export function ctx2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available');
  return ctx;
}

const _measureCanvas = document.createElement('canvas');
const _measureCtx = ctx2d(_measureCanvas);

function fontString(family: string, size: number): string {
  return `${size}px ${family}`;
}

// ---------------------------------------------------------------------------
// Ligature shaping (GSUB features) — mirrors printlabel.py's _lig_* helpers.
//
// Chrome/Edge shape SVG <text> with HarfBuzz (the same engine uharfbuzz
// wraps), so `font-feature-settings` reproduces the Python ligature
// substitution exactly. Measurement is synchronous (getComputedTextLength);
// rendering is async (SVG -> Image -> canvas) and cached per (text, font).
// ---------------------------------------------------------------------------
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

// CSS-safe font family: installed fonts can have names that are not valid
// unquoted (e.g. "Foo 3D"), and an invalid ctx.font is silently ignored.
function _cssFamily(family: string): string {
  return `'${family.replace(/'/g, '')}'`;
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
  t.setAttribute('font-family', _cssFamily(family));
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
function svgMeasure(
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
interface LigatureRender {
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
    const svg =
      `<svg xmlns="${_SVG_NS}" width="${w}" height="${h}">` +
      `<text x="${pad}" y="${baseline}" font-family="${_escapeXml(_cssFamily(family))}" font-size="${size}" ` +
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

// Pre-render every non-emoji chunk so the synchronous draw path can blit them.
async function preRenderLigatures(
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
function shapedWidth(font: MixedFont, text: string): number {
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

// ---------------------------------------------------------------------------
// WebFont — Pillow-like font surface over Canvas 2D
// ---------------------------------------------------------------------------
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
    _measureCtx.font = fontString(_cssFamily(this.family), this.size);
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

// ---------------------------------------------------------------------------
// Emoji raster (emoji_thumbnail / _emoji_raster_to_height)
// ---------------------------------------------------------------------------
interface EmojiRaster {
  raster: HTMLCanvasElement | null;
  width: number;
}

function emojiRasterToHeight(char: string, targetH: number, mono: boolean): EmojiRaster {
  const big = Math.max(32, Math.round(targetH * 2));
  const pad = Math.round(big * 0.6);
  const w = big * 2 + pad * 2;
  const h = big * 2 + pad * 2;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = ctx2d(cv);
  ctx.clearRect(0, 0, w, h);
  ctx.font = fontString(EMOJI_FONT_STACK, big);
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
function inkBBox(ctx: CanvasRenderingContext2D, w: number, h: number): BBox | null {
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
function luminanceMono(canvas: HTMLCanvasElement, lo = 140.0, hi = 175.0): void {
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

// ---------------------------------------------------------------------------
// MixedFont — emoji-aware wrapper (port of _MixedFont)
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// calculate_multiline_dimensions
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// _draw_text_mixed
// ---------------------------------------------------------------------------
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
        const entry = _ligRenderCache.get(
          _ligKey(
            chunk,
            fontUsed.family,
            fontUsed.size,
            font._ligatures,
            fill,
            strokeWidth,
            strokeFill,
          ),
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
  ctx.font = fontString(_cssFamily(font.family), font.size);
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

// ---------------------------------------------------------------------------
// draw_multiline_text
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// process_image — white-crop + aspect resize (async image load)
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// build_label
// ---------------------------------------------------------------------------
function checkFontSize(size: number): void {
  if (size > MAX_FONT_SIZE) throw new Error('The text has no visible characters.');
}

export async function buildLabel(args: LabelArgs): Promise<HTMLCanvasElement> {
  const tapeMm = Math.max(3.5, Math.min(12.0, Number(args.tape_width) || 12.0));
  const heightOfPrintable = Math.round((64.0 * tapeMm) / 12.0);
  const printBorder = (HEIGHT_OF_THE_IMAGE - heightOfPrintable) / 2;
  const emojiMode = args.emoji_print_area ? 'print' : 'line';
  const uniform = !!args.uniform_font;
  const mono = args.mono_emoji !== false;
  const fontFamily = args.fontname || 'Arial';

  const makeFont = (size: number) =>
    new MixedFont(fontFamily, size, {
      uniform,
      mono,
      lumaLo: args.luma_lo,
      lumaHi: args.luma_hi,
      ligatures: args.ligatures || null,
    });

  let text = (args.text_to_print || []).join(' ');
  if (text && args.unicode) {
    text = decodeUnicodeEscapes(text);
  }
  const tabW = Math.max(1, parseInt(String(args.tab_width), 10) || 8);
  if (text.includes('\t')) text = expandTabs(text, tabW);

  // The auto-fit can decrease the spacing. Do not change the args of the caller.
  let lineSpacing = args.line_spacing;
  if (!(lineSpacing > 0 && lineSpacing <= MAX_LINE_SPACING)) {
    throw new Error(`The line spacing must be more than 0 and not more than ${MAX_LINE_SPACING}.`);
  }

  let fontSize = 0;
  let fontHeight = 0;
  let font = makeFont(fontSize); // always replaced before it is read
  let fontWidth = 0;
  let lineHeights: number[] = [];
  let image: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D;

  if (text) {
    const hasNewlines = text.includes('\\n');
    if (hasNewlines) {
      const textLines = text.replace(/\\n/g, '\n').split('\n');
      if (args.fixed_font_size) {
        fontSize = args.fixed_font_size;
        font = makeFont(fontSize);
        const d = calculateMultilineDimensions(textLines, font, lineSpacing);
        fontWidth = d.width;
        fontHeight = d.height;
        lineHeights = d.lineHeights;
      } else {
        let stop = false;
        while (fontHeight !== heightOfPrintable) {
          if (fontHeight > heightOfPrintable) {
            if (textLines.length > 1) {
              const minSpacing = lineSpacing * 0.9;
              const step = 0.01;
              let newSpacing = lineSpacing;
              let foundFit = false;
              while (newSpacing > minSpacing) {
                newSpacing -= step;
                const d2 = calculateMultilineDimensions(textLines, font, newSpacing);
                if (d2.height === heightOfPrintable) {
                  lineSpacing = newSpacing;
                  fontWidth = d2.width;
                  fontHeight = d2.height;
                  foundFit = true;
                  break;
                }
              }
              if (foundFit) break;
            }
            fontSize -= 1;
            stop = true;
          } else {
            fontSize += 1;
            checkFontSize(fontSize);
          }
          font = makeFont(fontSize);
          const d = calculateMultilineDimensions(textLines, font, lineSpacing);
          fontWidth = d.width;
          fontHeight = d.height;
          lineHeights = d.lineHeights;
          if (stop) break;
        }
      }
      if (!args.font_scale) {
        font = makeFont(fontSize);
        if (emojiMode === 'line') font.setEmojiLineHeight(lineHeights[0] ?? 0);
        else font.setEmojiBand(printBorder);
        const d = calculateMultilineDimensions(textLines, font, lineSpacing);
        fontWidth = d.width;
        fontHeight = d.height;
        lineHeights = d.lineHeights;
      }
      let yPosition = printBorder;
      if (args.font_scale) {
        const scaled = Math.round(fontSize * (args.font_scale / 100.0));
        font = makeFont(scaled);
        let d = calculateMultilineDimensions(textLines, font, lineSpacing);
        if (emojiMode === 'line') font.setEmojiLineHeight(d.lineHeights[0] ?? 0);
        else font.setEmojiBand(printBorder);
        d = calculateMultilineDimensions(textLines, font, lineSpacing);
        fontWidth = d.width;
        fontHeight = d.height;
        lineHeights = d.lineHeights;
        yPosition = printBorder + Math.floor((heightOfPrintable - fontHeight) / 2);
      }
      let emojiStripW = 0;
      if (font._emojiBand) {
        emojiStripW = Math.max(0, ...textLines.map((l) => font.bandWidth(l)));
      }
      // With --ligatures the shaped advances can exceed the unshaped
      // measurement: widen the image so nothing is truncated on the right.
      let textW = fontWidth;
      if (args.ligatures) {
        textW = Math.max(fontWidth, ...textLines.map((l) => shapedWidth(font, l)));
      }
      const imgW = emojiStripW + textW + args.h_padding * 2 + 1 + args.end_margin;
      image = newCanvas(imgW, HEIGHT_OF_THE_IMAGE, '#fff');
      ctx = ctx2d(image);
      if (emojiStripW) {
        let xStrip = args.h_padding;
        for (const l of textLines) {
          for (const ch of l) {
            if (font.isEmoji(ch)) {
              const { raster, width } = font._raster(ch);
              if (raster)
                ctx.drawImage(raster, Math.round(xStrip), Math.round(printBorder + args.v_shift));
              xStrip += width;
            }
          }
        }
      }
      const textX = args.h_padding + emojiStripW;
      if (args.ligatures) {
        for (const l of textLines) {
          await preRenderLigatures(
            font,
            l,
            args.ligatures,
            args.fill,
            args.stroke_width,
            args.stroke_fill,
          );
        }
      }
      drawMultilineText(ctx, textLines, textX, yPosition + args.v_shift, font, {
        fill: args.fill,
        strokeWidth: args.stroke_width,
        strokeFill: args.stroke_fill,
        lineSpacing: lineSpacing,
        centerText: args.center_text,
        imageWidth: image.width,
      });
      if (args.text_size) {
        const textSize = Math.round(args.text_size / MM_PER_DOT) - args.h_padding - args.end_margin;
        const scaleFactor = fontWidth / textSize;
        image = affineScaleX(image, textSize + args.end_margin + args.h_padding, scaleFactor);
        ctx = ctx2d(image);
      }
    } else {
      // Single-line
      if (args.fixed_font_size) {
        fontSize = args.fixed_font_size;
        font = makeFont(fontSize);
        const b = font.getbbox(text, { anchor: 'lt', whole: true });
        fontWidth = b[2];
        fontHeight = b[3];
      } else {
        let stop = false;
        while (fontHeight !== heightOfPrintable) {
          if (fontHeight > heightOfPrintable) {
            fontSize -= 1;
            stop = true;
          } else {
            fontSize += 1;
            checkFontSize(fontSize);
          }
          font = makeFont(fontSize);
          const b = font.getbbox(text, { anchor: 'lt', whole: true });
          fontWidth = b[2];
          fontHeight = b[3];
          if (stop) break;
        }
      }
      if (!args.font_scale) {
        font = makeFont(fontSize);
        if (emojiMode === 'line') font.setEmojiLineHeight(fontHeight);
        else font.setEmojiBand(printBorder);
        const b = font.getbbox(text, { anchor: 'lt', whole: true });
        fontWidth = b[2];
        fontHeight = b[3];
      }
      let yPosition = printBorder;
      if (args.font_scale) {
        const scaled = Math.round(fontSize * (args.font_scale / 100.0));
        font = makeFont(scaled);
        if (emojiMode === 'line') font.setEmojiLineHeight(fontHeight);
        else font.setEmojiBand(printBorder);
        const b = font.getbbox(text, { anchor: 'lt', whole: true });
        fontWidth = b[2];
        fontHeight = b[3];
        yPosition = printBorder + Math.floor((heightOfPrintable - fontHeight) / 2);
      }
      let emojiStripW = 0;
      if (font._emojiBand) emojiStripW = font.bandWidth(text);
      let textW = fontWidth;
      if (args.ligatures) textW = Math.max(fontWidth, shapedWidth(font, text));
      const imgW = emojiStripW + textW + args.h_padding * 2 + 1 + args.end_margin;
      image = newCanvas(imgW, HEIGHT_OF_THE_IMAGE, '#fff');
      ctx = ctx2d(image);
      if (emojiStripW) {
        let xStrip = args.h_padding;
        for (const ch of text) {
          if (font.isEmoji(ch)) {
            const { raster, width } = font._raster(ch);
            if (raster)
              ctx.drawImage(raster, Math.round(xStrip), Math.round(printBorder + args.v_shift));
            xStrip += width;
          }
        }
      }
      const textX = args.h_padding + emojiStripW;
      if (args.ligatures) {
        await preRenderLigatures(
          font,
          text,
          args.ligatures,
          args.fill,
          args.stroke_width,
          args.stroke_fill,
        );
      }
      drawTextMixed(ctx, [textX, yPosition + args.v_shift], text, font, {
        whole: true,
        fill: args.fill,
        strokeWidth: args.stroke_width,
        strokeFill: args.stroke_fill,
      });
      if (args.text_size) {
        const textSize = Math.round(args.text_size / MM_PER_DOT) - args.h_padding - args.end_margin;
        const b = font.getbbox(text, { anchor: 'lt' });
        const textWidth = b ? b[2] - b[0] : 0;
        const scaleFactor = textWidth / textSize;
        image = affineScaleX(image, textSize + args.end_margin + args.h_padding, scaleFactor);
        ctx = ctx2d(image);
      }
    }
  } else {
    image = newCanvas(0, HEIGHT_OF_THE_IMAGE, '#fff');
    ctx = ctx2d(image);
  }

  // Merge images (in reverse order, like the original).
  if (args.merge?.length) {
    for (const src of [...args.merge].reverse()) {
      const loaded = await processImage(src, args.resize, args.white_level, heightOfPrintable);
      if (!loaded) throw new Error(`Invalid image "${src}"`);
      const gap = image.width ? args.merge_gap : 0;
      const dst = newCanvas(loaded.width + gap + image.width, HEIGHT_OF_THE_IMAGE, '#fff');
      const dctx = ctx2d(dst);
      dctx.drawImage(loaded, args.x_merge, args.y_merge);
      // Without text the label is 0 dots wide, and drawImage throws on an empty canvas.
      if (image.width) dctx.drawImage(image, loaded.width + gap, 0);
      image = dst;
      ctx = ctx2d(image);
    }
  }

  if (image.width === 0) throw new Error('Null image generated.');

  // Fixed width padding.
  if (args.fixed_width) {
    const targetWidthDots = Math.round(args.fixed_width / MM_PER_DOT);
    if (image.width < targetWidthDots) {
      const padded = newCanvas(targetWidthDots, image.height, '#fff');
      const pctx = ctx2d(padded);
      const xOffset = args.center_text ? Math.floor((targetWidthDots - image.width) / 2) : 0;
      pctx.drawImage(image, xOffset, 0);
      image = padded;
      ctx = ctx2d(image);
    }
  }

  // Rulers / guide lines.
  if (args.lines) {
    drawRulers(ctx, image, printBorder);
  }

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

// ---------------------------------------------------------------------------
// rasterize_label — rotate/invert/mirror + threshold + 128px pad
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function newCanvas(w: number, h: number, bg?: string): HTMLCanvasElement {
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

function affineScaleX(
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
