import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import fs from 'fs';
import path from 'path';
import type { FontClassification } from '../lib/fontCatalog.ts';
import {
  detectTextScript,
  getScriptPreferredFontFamily,
} from '../lib/languageSupport.ts';

interface RegisteredVariant {
  family: string;
  weight: number;
  italic: boolean;
  alias: string;
}

const registeredVariants: RegisteredVariant[] = [];
let initialized = false;

function tryRegisterVariant(
  filePath: string,
  family: string,
  weight: number,
  italic: boolean,
  isAbsolute = false
) {
  const fullPath = isAbsolute ? filePath : path.resolve(process.cwd(), filePath);
  if (!fs.existsSync(fullPath)) return;

  // @napi-rs/canvas GlobalFonts maps one face per alias string, so register
  // each weight/style combination with its own deterministic unique alias.
  const alias = `${family}__${weight}__${italic ? 'italic' : 'normal'}`;
  GlobalFonts.registerFromPath(fullPath, alias);
  registeredVariants.push({ family, weight, italic, alias });
}

export function ensureOpenSourceFontsRegistered(): void {
  if (initialized) return;
  initialized = true;

  // Playfair Display (400..900 normal & italic)
  for (const w of [400, 500, 600, 700, 800, 900]) {
    tryRegisterVariant(
      `node_modules/@fontsource/playfair-display/files/playfair-display-latin-${w}-normal.woff2`,
      'Playfair Display',
      w,
      false
    );
    tryRegisterVariant(
      `node_modules/@fontsource/playfair-display/files/playfair-display-latin-${w}-italic.woff2`,
      'Playfair Display',
      w,
      true
    );
  }

  // Lora (400..700 normal & italic)
  for (const w of [400, 500, 600, 700]) {
    tryRegisterVariant(
      `node_modules/@fontsource/lora/files/lora-latin-${w}-normal.woff2`,
      'Lora',
      w,
      false
    );
    tryRegisterVariant(
      `node_modules/@fontsource/lora/files/lora-latin-${w}-italic.woff2`,
      'Lora',
      w,
      true
    );
  }

  // Montserrat (100 Thin..900 Black, normal & italic)
  for (const w of [100, 200, 300, 400, 500, 600, 700, 800, 900]) {
    tryRegisterVariant(
      `node_modules/@fontsource/montserrat/files/montserrat-latin-${w}-normal.woff2`,
      'Montserrat',
      w,
      false
    );
    tryRegisterVariant(
      `node_modules/@fontsource/montserrat/files/montserrat-latin-${w}-italic.woff2`,
      'Montserrat',
      w,
      true
    );
  }

  // Plus Jakarta Sans (200..800 normal & italic)
  for (const w of [200, 300, 400, 500, 600, 700, 800]) {
    tryRegisterVariant(
      `node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-${w}-normal.woff2`,
      'Plus Jakarta Sans',
      w,
      false
    );
    tryRegisterVariant(
      `node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-${w}-italic.woff2`,
      'Plus Jakarta Sans',
      w,
      true
    );
  }

  // DM Sans (100 Thin..900 Black, normal & italic)
  for (const w of [100, 200, 300, 400, 500, 600, 700, 800, 900]) {
    tryRegisterVariant(
      `node_modules/@fontsource/dm-sans/files/dm-sans-latin-${w}-normal.woff2`,
      'DM Sans',
      w,
      false
    );
    tryRegisterVariant(
      `node_modules/@fontsource/dm-sans/files/dm-sans-latin-${w}-italic.woff2`,
      'DM Sans',
      w,
      true
    );
  }

  // Oswald (condensed display, 200..700 normal)
  for (const w of [200, 300, 400, 500, 600, 700]) {
    tryRegisterVariant(
      `node_modules/@fontsource/oswald/files/oswald-latin-${w}-normal.woff2`,
      'Oswald',
      w,
      false
    );
  }

  // JetBrains Mono (100..800 normal & italic)
  for (const w of [100, 200, 300, 400, 500, 600, 700, 800]) {
    tryRegisterVariant(
      `node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff2`,
      'JetBrains Mono',
      w,
      false
    );
    tryRegisterVariant(
      `node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-italic.woff2`,
      'JetBrains Mono',
      w,
      true
    );
  }

  // Dancing Script (400..700 normal)
  for (const w of [400, 500, 600, 700]) {
    tryRegisterVariant(
      `node_modules/@fontsource/dancing-script/files/dancing-script-latin-${w}-normal.woff2`,
      'Dancing Script',
      w,
      false
    );
  }

  // Multilingual Unicode Noto & Pan-CJK system vector fonts
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf', 'Noto Sans', 400, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSans-Italic.ttf', 'Noto Sans', 400, true, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf', 'Noto Sans', 700, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSans-BoldItalic.ttf', 'Noto Sans', 700, true, true);

  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf', 'Noto Serif', 400, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSerif-Italic.ttf', 'Noto Serif', 400, true, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSerif-Bold.ttf', 'Noto Serif', 700, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSerif-BoldItalic.ttf', 'Noto Serif', 700, true, true);

  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf', 'Noto Sans Arabic', 400, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSansArabic-Bold.ttf', 'Noto Sans Arabic', 700, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoNaskhArabic-Regular.ttf', 'Noto Naskh Arabic', 400, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoNaskhArabic-Bold.ttf', 'Noto Naskh Arabic', 700, false, true);

  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSansThai-Regular.ttf', 'Noto Sans Thai', 400, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSansThai-Bold.ttf', 'Noto Sans Thai', 700, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSerifThai-Regular.ttf', 'Noto Serif Thai', 400, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSerifThai-Bold.ttf', 'Noto Serif Thai', 700, false, true);

  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf', 'Noto Sans Devanagari', 400, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf', 'Noto Sans Devanagari', 700, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSerifDevanagari-Regular.ttf', 'Noto Serif Devanagari', 400, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSerifDevanagari-Bold.ttf', 'Noto Serif Devanagari', 700, false, true);

  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSansHebrew-Regular.ttf', 'Noto Sans Hebrew', 400, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSansHebrew-Bold.ttf', 'Noto Sans Hebrew', 700, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSerifHebrew-Regular.ttf', 'Noto Serif Hebrew', 400, false, true);
  tryRegisterVariant('/usr/share/fonts/truetype/noto/NotoSerifHebrew-Bold.ttf', 'Noto Serif Hebrew', 700, false, true);

  tryRegisterVariant(
    '/usr/share/fonts/ghostscript/9.55.0/Resource/CIDFSubst/DroidSansFallback.ttf',
    'Noto CJK Sans',
    400,
    false,
    true
  );
}

export function fontSupportsNativeItalic(family: string): boolean {
  const lower = family.trim().toLowerCase();
  return (
    lower !== 'oswald' &&
    lower !== 'dancing script' &&
    lower !== 'noto cjk sans' &&
    !lower.includes('arabic') &&
    !lower.includes('thai') &&
    !lower.includes('devanagari') &&
    !lower.includes('hebrew')
  );
}

function findVariantInFamily(
  familyName: string,
  weight: number,
  italic: boolean
): RegisteredVariant | null {
  const pool = registeredVariants.filter(
    (v) => v.family.toLowerCase() === familyName.toLowerCase()
  );
  if (pool.length === 0) return null;

  const italicPool = pool.filter((v) => v.italic === italic);
  const activePool = italicPool.length > 0 ? italicPool : pool;

  let best = activePool[0];
  let bestDiff = Infinity;
  for (const v of activePool) {
    const diff = Math.abs(v.weight - weight);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = v;
    }
  }
  return best;
}

export function resolveCanvasFontVariant(
  family: string,
  weight: number,
  italic: boolean,
  sampleText = '',
  classification: FontClassification = 'sans'
): {
  alias: string;
  fontStack: string;
  matchedNativeItalic: boolean;
  matchedWeight: number;
  needsSyntheticBold: boolean;
} {
  ensureOpenSourceFontsRegistered();

  const script = detectTextScript(sampleText);
  const scriptPreferredFamily = getScriptPreferredFontFamily(script, classification);

  const familyOrder = [
    ...(scriptPreferredFamily ? [scriptPreferredFamily] : []),
    family,
    'DM Sans',
    'Montserrat',
    'Plus Jakarta Sans',
    'Playfair Display',
    'Oswald',
    'Lora',
    'JetBrains Mono',
    'Dancing Script',
    'Noto Sans',
    'Noto CJK Sans',
  ];

  let chosen: RegisteredVariant | null = null;
  for (const candFamily of familyOrder) {
    const found = findVariantInFamily(candFamily, weight, italic);
    if (found) {
      chosen = found;
      break;
    }
  }

  if (!chosen) {
    return {
      alias: 'sans-serif',
      fontStack: 'sans-serif',
      matchedNativeItalic: false,
      matchedWeight: weight,
      needsSyntheticBold: false,
    };
  }

  // Always include Noto & Pan-CJK in fallback stack so mixed-script strings
  // (e.g. "Promo 冬のセール 2026" or "Diskon 50% اليوم") never drop characters.
  const fallbacks: string[] = [`"${chosen.alias}"`];
  const unicodeExtras = [
    findVariantInFamily(weight >= 650 ? 'Noto Sans' : 'Noto Sans', weight, italic),
    findVariantInFamily('Noto CJK Sans', 400, false),
    findVariantInFamily('Noto Sans Arabic', weight >= 650 ? 700 : 400, false),
    findVariantInFamily('Noto Sans Thai', weight >= 650 ? 700 : 400, false),
    findVariantInFamily('Noto Sans Devanagari', weight >= 650 ? 700 : 400, false),
  ];
  for (const extra of unicodeExtras) {
    if (extra && !fallbacks.includes(`"${extra.alias}"`)) {
      fallbacks.push(`"${extra.alias}"`);
    }
  }
  fallbacks.push('sans-serif');

  const needsSyntheticBold = weight >= 650 && chosen.weight < 600;

  return {
    alias: chosen.alias,
    fontStack: fallbacks.join(', '),
    matchedNativeItalic: chosen.italic === italic,
    matchedWeight: chosen.weight,
    needsSyntheticBold,
  };
}

export function resolveCanvasFontFamily(family: string): string {
  return resolveCanvasFontVariant(family, 400, false).alias;
}

const measureCanvas = createCanvas(64, 64);
const measureCtx = measureCanvas.getContext('2d');

export function measureLineWidthWithCanvas(
  line: string,
  fontFamily: string,
  fontSizePx: number,
  weight: number,
  italic: boolean,
  letterSpacingEm: number,
  classification: FontClassification = 'sans'
): number {
  const variant = resolveCanvasFontVariant(
    fontFamily,
    weight,
    italic,
    line,
    classification
  );
  measureCtx.font = `${fontSizePx}px ${variant.fontStack}`;
  const baseWidth = measureCtx.measureText(line).width;
  const trackingExtra = Math.max(0, line.length - 1) * (fontSizePx * letterSpacingEm);
  return baseWidth + trackingExtra;
}
