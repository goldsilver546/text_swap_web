import type { FontClassification } from './fontCatalog.ts';

export type OcrLanguageId =
  | 'auto'
  | 'ind'
  | 'eng'
  | 'vie'
  | 'jpn'
  | 'chi_sim'
  | 'chi_tra'
  | 'kor'
  | 'ara'
  | 'tha'
  | 'rus'
  | 'hin'
  | 'fra'
  | 'spa'
  | 'deu';

export type TextScriptType =
  | 'latin'
  | 'vietnamese'
  | 'cyrillic'
  | 'arabic'
  | 'hebrew'
  | 'japanese'
  | 'chinese'
  | 'korean'
  | 'thai'
  | 'devanagari';

export interface OcrLanguageOption {
  id: OcrLanguageId;
  label: string;
  tesseractCode: string;
  sampleHint: string;
}

export const OCR_LANGUAGE_OPTIONS: OcrLanguageOption[] = [
  {
    id: 'auto',
    label: 'Auto (ID / EN / Multi-Latin)',
    tesseractCode: 'eng+ind',
    sampleHint: 'Indonesian, English, Malay, European',
  },
  {
    id: 'ind',
    label: 'Bahasa Indonesia / Melayu',
    tesseractCode: 'ind+eng',
    sampleHint: 'Menu, promo, spanduk Indonesia',
  },
  {
    id: 'eng',
    label: 'English',
    tesseractCode: 'eng',
    sampleHint: 'English posters & signage',
  },
  {
    id: 'jpn',
    label: 'Japanese (日本語)',
    tesseractCode: 'jpn+eng',
    sampleHint: '漢字・ひらがな・カタカナ',
  },
  {
    id: 'chi_sim',
    label: 'Chinese Simplified (简体中文)',
    tesseractCode: 'chi_sim+eng',
    sampleHint: '简体中文海报与菜单',
  },
  {
    id: 'chi_tra',
    label: 'Chinese Traditional (繁體中文)',
    tesseractCode: 'chi_tra+eng',
    sampleHint: '繁體中文海報與菜單',
  },
  {
    id: 'kor',
    label: 'Korean (한국어)',
    tesseractCode: 'kor+eng',
    sampleHint: '한국어 포스터 및 메뉴',
  },
  {
    id: 'ara',
    label: 'Arabic (العربية)',
    tesseractCode: 'ara+eng',
    sampleHint: 'ملصقات وقوائم عربية (RTL)',
  },
  {
    id: 'tha',
    label: 'Thai (ไทย)',
    tesseractCode: 'tha+eng',
    sampleHint: 'โปสเตอร์และเมนูภาษาไทย',
  },
  {
    id: 'rus',
    label: 'Russian / Cyrillic (Русский)',
    tesseractCode: 'rus+eng',
    sampleHint: 'Кириллица и русские афиши',
  },
  {
    id: 'hin',
    label: 'Hindi / Devanagari (हिन्दी)',
    tesseractCode: 'hin+eng',
    sampleHint: 'हिन्दी पोस्टर और मेनू',
  },
  {
    id: 'vie',
    label: 'Vietnamese (Tiếng Việt)',
    tesseractCode: 'vie+eng',
    sampleHint: 'Áp phích & thực đơn tiếng Việt',
  },
  {
    id: 'fra',
    label: 'French (Français)',
    tesseractCode: 'fra+eng',
    sampleHint: 'Affiches et menus français',
  },
  {
    id: 'spa',
    label: 'Spanish (Español)',
    tesseractCode: 'spa+eng',
    sampleHint: 'Carteles y menús en español',
  },
  {
    id: 'deu',
    label: 'German (Deutsch)',
    tesseractCode: 'deu+eng',
    sampleHint: 'Deutsche Plakate & Speisekarten',
  },
];

const RTL_CHAR_REGEX =
  /[\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const HEBREW_CHAR_REGEX = /[\u0590-\u05FF]/;
const KANA_CHAR_REGEX = /[\u3040-\u30FF\u31F0-\u31FF]/;
const HANGUL_CHAR_REGEX = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/;
const HAN_CHAR_REGEX = /[\u4E00-\u9FFF\u3400-\u4DBF]/;
const THAI_CHAR_REGEX = /[\u0E00-\u0E7F]/;
const DEVANAGARI_CHAR_REGEX = /[\u0900-\u097F]/;
const CYRILLIC_CHAR_REGEX = /[\u0400-\u04FF]/;
const VIETNAMESE_CHAR_REGEX =
  /[ăâđêôơưĂÂĐÊÔƠƯàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;

export function hasRtlCharacters(text: string): boolean {
  return RTL_CHAR_REGEX.test(text);
}

export function isCjkOrThaiText(text: string): boolean {
  return (
    KANA_CHAR_REGEX.test(text) ||
    HAN_CHAR_REGEX.test(text) ||
    HANGUL_CHAR_REGEX.test(text) ||
    THAI_CHAR_REGEX.test(text)
  );
}

export function hasNoCaseDistinctionScript(script: TextScriptType): boolean {
  return (
    script === 'arabic' ||
    script === 'hebrew' ||
    script === 'japanese' ||
    script === 'chinese' ||
    script === 'korean' ||
    script === 'thai' ||
    script === 'devanagari'
  );
}

export function detectTextScript(text: string): TextScriptType {
  if (!text) return 'latin';
  if (ARABIC_CHAR_REGEX.test(text)) return 'arabic';
  if (HEBREW_CHAR_REGEX.test(text)) return 'hebrew';
  if (KANA_CHAR_REGEX.test(text)) return 'japanese';
  if (HANGUL_CHAR_REGEX.test(text)) return 'korean';
  if (HAN_CHAR_REGEX.test(text)) return 'chinese';
  if (THAI_CHAR_REGEX.test(text)) return 'thai';
  if (DEVANAGARI_CHAR_REGEX.test(text)) return 'devanagari';
  if (CYRILLIC_CHAR_REGEX.test(text)) return 'cyrillic';
  if (VIETNAMESE_CHAR_REGEX.test(text)) return 'vietnamese';
  return 'latin';
}

export function resolveTesseractLangCode(language: OcrLanguageId = 'auto'): string {
  const found = OCR_LANGUAGE_OPTIONS.find((opt) => opt.id === language);
  return found?.tesseractCode ?? 'eng+ind';
}

export function inferTesseractLangFromText(
  text: string,
  fallbackLanguage: OcrLanguageId = 'auto'
): string {
  const script = detectTextScript(text);
  switch (script) {
    case 'arabic':
      return 'ara+eng';
    case 'hebrew':
      return 'heb+eng';
    case 'japanese':
      return 'jpn+eng';
    case 'korean':
      return 'kor+eng';
    case 'chinese':
      return fallbackLanguage === 'chi_tra' ? 'chi_tra+eng' : 'chi_sim+eng';
    case 'thai':
      return 'tha+eng';
    case 'devanagari':
      return 'hin+eng';
    case 'cyrillic':
      return 'rus+eng';
    case 'vietnamese':
      return 'vie+eng';
    case 'latin':
    default:
      return resolveTesseractLangCode(fallbackLanguage);
  }
}

export function getScriptPreferredFontFamily(
  script: TextScriptType,
  classification: FontClassification
): string | null {
  switch (script) {
    case 'arabic':
      return classification === 'serif' || classification === 'script'
        ? 'Noto Naskh Arabic'
        : 'Noto Sans Arabic';
    case 'hebrew':
      return classification === 'serif' ? 'Noto Serif Hebrew' : 'Noto Sans Hebrew';
    case 'japanese':
    case 'chinese':
    case 'korean':
      return 'Noto CJK Sans';
    case 'thai':
      return classification === 'serif' ? 'Noto Serif Thai' : 'Noto Sans Thai';
    case 'devanagari':
      return classification === 'serif'
        ? 'Noto Serif Devanagari'
        : 'Noto Sans Devanagari';
    case 'cyrillic':
    case 'vietnamese':
      return classification === 'serif' ? 'Noto Serif' : 'Noto Sans';
    case 'latin':
    default:
      return null;
  }
}
