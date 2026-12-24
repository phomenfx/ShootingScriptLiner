import {
  cssFontFamily,
  defaultBundledFont,
  ensureViewerFontLoaded,
  fontOptionsFromManifest,
  loadFontManifest,
  type FontOption,
} from "./bundledFonts";

export {
  getBundledFontLoadErrors,
  parseFontFamilies,
  sanitizePdfExportText,
} from "./bundledFonts";

let fontOptions: FontOption[] = [];
let loadPromise: Promise<void> | null = null;

export function getFontOptions(): FontOption[] {
  return fontOptions;
}

/** Load manifest + dropdown options; preload default font only. */
export async function loadBundledFonts(): Promise<void> {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const manifest = await loadFontManifest();
    fontOptions = fontOptionsFromManifest(manifest);
    await ensureViewerFontLoaded(cssFontFamily(defaultBundledFont(manifest)));
  })();
  return loadPromise;
}

export { ensureViewerFontLoaded } from "./bundledFonts";
