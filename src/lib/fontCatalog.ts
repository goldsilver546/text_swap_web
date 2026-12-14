export type FontClassification = 'serif' | 'sans' | 'script' | 'display' | 'mono';

export interface CatalogFont {
  family: string;
  classification: FontClassification;
  weights: number[];
  supportsItalic: boolean;
  googleFontsUrlName: string;
  avgAdvanceRatio: number;
  aliases: string[];
}

export interface FontStylePreset {
  id: string;
  label: string;
  weight: number;
  italic: boolean;
}

export const FONT_STYLE_PRESETS: FontStylePreset[] = [
  { id: '100-normal', label: 'Thin', weight: 100, italic: false },
  { id: '100-italic', label: 'Thin Italic', weight: 100, italic: true },
  { id: '200-normal', label: 'Extra-Light', weight: 200, italic: false },
  { id: '300-normal', label: 'Light', weight: 300, italic: false },
  { id: '300-italic', label: 'Light Italic', weight: 300, italic: true },
  { id: '400-normal', label: 'Regular', weight: 400, italic: false },
  { id: '400-italic', label: 'Italic', weight: 400, italic: true },
  { id: '500-normal', label: 'Medium', weight: 500, italic: false },
  { id: '500-italic', label: 'Medium Italic', weight: 500, italic: true },
  { id: '600-normal', label: 'Semi-Bold', weight: 600, italic: false },
  { id: '600-italic', label: 'Semi-Bold Italic', weight: 600, italic: true },
  { id: '700-normal', label: 'Bold', weight: 700, italic: false },
  { id: '700-italic', label: 'Bold Italic', weight: 700, italic: true },
  { id: '800-normal', label: 'Extra-Bold', weight: 800, italic: false },
  { id: '800-italic', label: 'Extra-Bold Italic', weight: 800, italic: true },
  { id: '900-normal', label: 'Black', weight: 900, italic: false },
  { id: '900-italic', label: 'Black Italic', weight: 900, italic: true },
];

export function resolveClosestStylePreset(
  weight: number,
  italic: boolean
): FontStylePreset {
  const clamped = Math.max(100, Math.min(900, Math.round(weight / 100) * 100));
  const exact = FONT_STYLE_PRESETS.find(
    (p) => p.weight === clamped && p.italic === italic
  );
  if (exact) return exact;

  // Fallback to closest weight with same italic flag
  const sameItalic = FONT_STYLE_PRESETS.filter((p) => p.italic === italic);
  let best = sameItalic[0] ?? FONT_STYLE_PRESETS[5];
  let bestDiff = Infinity;
  for (const cand of sameItalic) {
    const diff = Math.abs(cand.weight - clamped);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = cand;
    }
  }
  return best;
}

export function formatFontStyleLabel(weight: number, italic: boolean): string {
  return resolveClosestStylePreset(weight, italic).label;
}

export const BUNDLED_FONT_CATALOG: CatalogFont[] = [
  {
    family: 'Playfair Display',
    classification: 'serif',
    weights: [400, 500, 600, 700, 800, 900],
    supportsItalic: true,
    googleFontsUrlName: 'Playfair+Display',
    avgAdvanceRatio: 0.54,
    aliases: ['playfair', 'didot', 'bodoni', 'baskerville', 'garamond', 'georgia', 'times'],
  },
  {
    family: 'Lora',
    classification: 'serif',
    weights: [400, 500, 600, 700],
    supportsItalic: true,
    googleFontsUrlName: 'Lora',
    avgAdvanceRatio: 0.53,
    aliases: ['lora', 'caslon', 'sabon', 'palatino'],
  },
  {
    family: 'Montserrat',
    classification: 'sans',
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    supportsItalic: true,
    googleFontsUrlName: 'Montserrat',
    avgAdvanceRatio: 0.57,
    aliases: ['montserrat', 'gotham', 'proxima', 'avenir', 'futura', 'raleway'],
  },
  {
    family: 'Plus Jakarta Sans',
    classification: 'sans',
    weights: [200, 300, 400, 500, 600, 700, 800],
    supportsItalic: true,
    googleFontsUrlName: 'Plus+Jakarta+Sans',
    avgAdvanceRatio: 0.56,
    aliases: ['jakarta', 'circular', 'manrope', 'outfit'],
  },
  {
    family: 'DM Sans',
    classification: 'sans',
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    supportsItalic: true,
    googleFontsUrlName: 'DM+Sans',
    avgAdvanceRatio: 0.54,
    aliases: ['dm sans', 'helvetica', 'arial', 'inter', 'roboto', 'open sans'],
  },
  {
    family: 'Oswald',
    classification: 'display',
    weights: [200, 300, 400, 500, 600, 700],
    supportsItalic: false,
    googleFontsUrlName: 'Oswald',
    avgAdvanceRatio: 0.42,
    aliases: ['oswald', 'bebas', 'anton', 'impact', 'din condensed', 'condensed', 'league gothic'],
  },
  {
    family: 'JetBrains Mono',
    classification: 'mono',
    weights: [100, 200, 300, 400, 500, 600, 700, 800],
    supportsItalic: true,
    googleFontsUrlName: 'JetBrains+Mono',
    avgAdvanceRatio: 0.6,
    aliases: ['jetbrains', 'courier', 'consolas', 'monaco', 'ibm plex mono'],
  },
  {
    family: 'Dancing Script',
    classification: 'script',
    weights: [400, 500, 600, 700],
    supportsItalic: false,
    googleFontsUrlName: 'Dancing+Script',
    avgAdvanceRatio: 0.48,
    aliases: ['brush', 'cursive', 'handwriting', 'pacifico', 'lobster'],
  },
  {
    family: 'Noto Sans',
    classification: 'sans',
    weights: [400, 700],
    supportsItalic: true,
    googleFontsUrlName: 'Noto+Sans',
    avgAdvanceRatio: 0.55,
    aliases: ['noto sans', 'cyrillic', 'vietnamese', 'multilingual sans'],
  },
  {
    family: 'Noto Serif',
    classification: 'serif',
    weights: [400, 700],
    supportsItalic: true,
    googleFontsUrlName: 'Noto+Serif',
    avgAdvanceRatio: 0.55,
    aliases: ['noto serif', 'multilingual serif'],
  },
];

export interface MatchedFontResult {
  matchedFamily: string;
  classification: FontClassification;
  isApproximate: boolean;
  freeAlternatives: string[];
}

export function matchFontCandidate(
  detectedName: string,
  classification: FontClassification,
  confidence: number
): MatchedFontResult {
  const normalized = detectedName.trim().toLowerCase();

  // 1. Direct family name match
  const exact = BUNDLED_FONT_CATALOG.find(
    (entry) => entry.family.toLowerCase() === normalized
  );
  if (exact) {
    const alts = BUNDLED_FONT_CATALOG.filter(
      (f) => f.classification === exact.classification && f.family !== exact.family
    ).map((f) => f.family);

    return {
      matchedFamily: exact.family,
      classification: exact.classification,
      isApproximate: confidence < 0.72,
      freeAlternatives: alts.length > 0 ? alts : ['DM Sans', 'Montserrat', 'Playfair Display'],
    };
  }

  // 2. Alias / partial match
  const aliasMatch = BUNDLED_FONT_CATALOG.find((entry) =>
    entry.aliases.some((alias) => normalized.includes(alias))
  );
  if (aliasMatch) {
    const alts = BUNDLED_FONT_CATALOG.filter(
      (f) => f.classification === aliasMatch.classification && f.family !== aliasMatch.family
    ).map((f) => f.family);

    return {
      matchedFamily: aliasMatch.family,
      classification: aliasMatch.classification,
      isApproximate: true,
      freeAlternatives: alts.length > 0 ? alts : ['DM Sans', 'Montserrat', 'Lora'],
    };
  }

  // 3. Classification fallback
  const fallback =
    BUNDLED_FONT_CATALOG.find((entry) => entry.classification === classification) ??
    BUNDLED_FONT_CATALOG[4]; // DM Sans

  const alts = BUNDLED_FONT_CATALOG.filter(
    (f) => f.classification === fallback.classification && f.family !== fallback.family
  ).map((f) => f.family);

  return {
    matchedFamily: fallback.family,
    classification: fallback.classification,
    isApproximate: true,
    freeAlternatives: alts.length > 0 ? alts : ['DM Sans', 'Montserrat', 'Playfair Display'],
  };
}

export function estimateCharAdvancePx(
  ch: string,
  fontSizePx: number,
  classification: FontClassification,
  weight: number,
  letterSpacingEm: number
): number {
  // Zero-width combining diacritics (Thai, Devanagari, Arabic harakat, Vietnamese decomposed)
  if (/^\p{Mn}$/u.test(ch)) {
    return 0;
  }

  // Full-width CJK ideographs, Hiragana, Katakana, Hangul syllables
  if (/[\u3000-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/.test(ch)) {
    return fontSizePx * (0.98 + letterSpacingEm);
  }

  // Arabic & Hebrew scripts
  if (/[\u0590-\u06FF]/.test(ch)) {
    return fontSizePx * (ch === ' ' ? 0.3 : 0.48);
  }

  const baseByClass: Record<FontClassification, number> = {
    serif: 0.53,
    sans: 0.55,
    display: 0.43,
    script: 0.49,
    mono: 0.6,
  };

  let ratio = baseByClass[classification] ?? 0.55;

  if (classification !== 'mono') {
    if (ch === ' ') ratio *= 0.52;
    else if ('ilI1|.,!:\';'.includes(ch)) ratio *= 0.46;
    else if ('mwMW@%'.includes(ch)) ratio *= 1.42;
    else if (ch >= 'A' && ch <= 'Z') ratio *= 1.15;
    else if (ch >= '0' && ch <= '9') ratio *= 1.02;
  }

  if (weight >= 650) {
    ratio *= 1.05;
  }

  return fontSizePx * (ratio + letterSpacingEm);
}
