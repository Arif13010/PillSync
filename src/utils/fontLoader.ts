const loadedLangFonts = new Set<string>();

/**
 * Dynamically load bundled @fontsource CSS for the requested Indian script only when needed.
 */
export async function ensureLanguageFontsLoaded(langCode?: string): Promise<void> {
  const code = (langCode || 'en').toLowerCase();
  if (code === 'en' || loadedLangFonts.has(code)) return;

  try {
    if (code === 'hi' || code === 'mr') {
      loadedLangFonts.add('hi');
      loadedLangFonts.add('mr');
      await Promise.all([
        import('@fontsource/noto-sans-devanagari/400.css'),
        import('@fontsource/noto-sans-devanagari/600.css'),
        import('@fontsource/noto-sans-devanagari/700.css'),
      ]);
    } else if (code === 'ur') {
      loadedLangFonts.add('ur');
      await Promise.all([
        import('@fontsource/noto-nastaliq-urdu/400.css'),
        import('@fontsource/noto-nastaliq-urdu/700.css'),
      ]);
    } else if (code === 'bn') {
      loadedLangFonts.add('bn');
      await Promise.all([
        import('@fontsource/noto-sans-bengali/400.css'),
        import('@fontsource/noto-sans-bengali/600.css'),
        import('@fontsource/noto-sans-bengali/700.css'),
      ]);
    } else if (code === 'te') {
      loadedLangFonts.add('te');
      await Promise.all([
        import('@fontsource/noto-sans-telugu/400.css'),
        import('@fontsource/noto-sans-telugu/600.css'),
        import('@fontsource/noto-sans-telugu/700.css'),
      ]);
    } else if (code === 'ta') {
      loadedLangFonts.add('ta');
      await Promise.all([
        import('@fontsource/noto-sans-tamil/400.css'),
        import('@fontsource/noto-sans-tamil/600.css'),
        import('@fontsource/noto-sans-tamil/700.css'),
      ]);
    }
  } catch (err) {
    console.warn(`[FontLoader] Failed to load font for ${code}:`, err);
  }
}
