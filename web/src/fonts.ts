/*
 * fonts.ts — the font lists of the browser and of the user.
 */

import { featureTags } from './font-file';
import { embedFont, probeLigatureFeatures } from './label/ligatures';

// Used until the browser gives the list of installed fonts.
export const COMMON_FONTS = [
  'Arial',
  'Arial Black',
  'Calibri',
  'Cambria',
  'Candara',
  'Comic Sans MS',
  'Consolas',
  'Courier New',
  'DejaVu Sans',
  'DejaVu Sans Mono',
  'Georgia',
  'Helvetica',
  'Impact',
  'Liberation Sans',
  'Lucida Console',
  'Menlo',
  'Monaco',
  'Noto Sans',
  'Roboto',
  'Segoe UI',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Ubuntu',
  'Verdana',
];

export type FontStyle = Pick<FontData, 'style' | 'postscriptName' | 'blob'>;

/** The styles of each installed family, in alphabetical order of the family. */
export type InstalledFonts = Map<string, FontStyle[]>;

export const canListFonts = (): boolean => 'queryLocalFonts' in window;

export async function mayListFonts(): Promise<boolean> {
  const permission = await navigator.permissions.query({ name: 'local-fonts' }).catch(() => null);
  return permission?.state === 'granted';
}

/** The browser asks for the permission only after a click. */
export async function listInstalledFonts(): Promise<InstalledFonts> {
  const fonts = await window.queryLocalFonts();
  if (!fonts.length) throw new Error('The browser gave no fonts. Allow fonts for this site.');
  const families: InstalledFonts = new Map();
  for (const font of fonts) {
    families.set(font.family, [...(families.get(font.family) ?? []), font]);
  }
  return new Map([...families].sort(([a], [b]) => a.localeCompare(b)));
}

export function regularStyle(styles: FontStyle[]): string {
  return (styles.find((s) => s.style === 'Regular') ?? styles[0])?.postscriptName ?? '';
}

// A style is drawn through its PostScript name: a FontFace with that family
// name gives the canvas the exact face, and Chrome resolves the same name in
// the SVG ligature path, which cannot see the page's FontFaces.
const activeStyles = new Set<string>();
export async function activateStyle(postscriptName: string): Promise<void> {
  if (activeStyles.has(postscriptName)) return;
  const face = new FontFace(postscriptName, `local('${postscriptName}')`);
  await face.load();
  document.fonts.add(face);
  activeStyles.add(postscriptName);
}

const loadedFeatures = new Map<string, string[] | null>();

/** Adds the font to the page and gives its family name: the name of the file. */
export async function loadFontFile(file: File): Promise<string> {
  const family = file.name.replace(/\.[^.]+$/, '');
  const bytes = await file.arrayBuffer();
  const face = new FontFace(family, bytes);
  await face.load();
  for (const old of [...document.fonts]) {
    if (old.family.replace(/^["']|["']$/g, '') === family) document.fonts.delete(old);
  }
  document.fonts.add(face);
  loadedFeatures.set(family, featureTags(bytes));
  await embedFont(family, bytes);
  return family;
}

/**
 * The OpenType features of a font. Without its file, the page finds only the
 * features that change a width, and `isComplete` is false.
 */
export async function fontFeatures(
  family: string,
  style?: FontStyle,
): Promise<{ features: string[]; isComplete: boolean }> {
  let tags = loadedFeatures.get(family) ?? null;
  if (style) {
    const file = await style.blob().catch(() => null);
    tags = file && featureTags(await file.arrayBuffer());
  }
  return {
    features: tags ?? probeLigatureFeatures(style?.postscriptName ?? family),
    isComplete: tags !== null,
  };
}
