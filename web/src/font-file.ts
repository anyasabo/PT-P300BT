/*
 * font-file.ts — reads the OpenType features from the bytes of a font file.
 *
 * printlabel.py does the same with fontTools (_lig_features). The browser has no
 * API for it. Format: https://learn.microsoft.com/typography/opentype/spec/otff
 */

const TTC = 'ttcf';
const WOFF = 'wOFF';
const WOFF2 = 'wOF2';

/**
 * The feature tags in the GSUB table, sorted. Null if the page cannot read the
 * format (WOFF and WOFF2 are compressed) or if the file is damaged.
 */
export function featureTags(file: ArrayBuffer): string[] | null {
  try {
    const view = new DataView(file);
    const tag = (at: number) =>
      String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));

    const signature = tag(0);
    if (signature === WOFF || signature === WOFF2) return null;
    // A collection has many fonts. They usually share the GSUB table, so read the first.
    const font = signature === TTC ? view.getUint32(12) : 0;

    const tableCount = view.getUint16(font + 4);
    for (let i = 0; i < tableCount; i++) {
      const record = font + 12 + i * 16;
      if (tag(record) !== 'GSUB') continue;
      const gsub = view.getUint32(record + 8);
      const list = gsub + view.getUint16(gsub + 6);
      const count = view.getUint16(list);
      const tags = Array.from({ length: count }, (_, n) => tag(list + 2 + n * 6));
      return [...new Set(tags)].sort();
    }
    return [];
  } catch {
    return null; // An offset is outside the file.
  }
}
