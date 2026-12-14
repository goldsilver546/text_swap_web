import sharp from 'sharp';
import { createWorker, type Worker } from 'tesseract.js';
import { matchFontCandidate, type FontClassification } from '../lib/fontCatalog.ts';
import type { SelectionAnalysisResult, SelectionBox } from '../lib/analysisSchema.ts';
import {
  detectTextScript,
  getScriptPreferredFontFamily,
  hasNoCaseDistinctionScript,
  resolveTesseractLangCode,
  type OcrLanguageId,
} from '../lib/languageSupport.ts';

interface TesseractWord {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

interface TesseractLine {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  words: TesseractWord[];
}

export interface TesseractOcrResult {
  text: string;
  lines: TesseractLine[];
}

const MAX_CACHED_WORKERS = 2;
const workerPool = new Map<string, Promise<Worker>>();
let queueTail: Promise<unknown> = Promise.resolve();

async function getSharedWorker(ocrLang = 'eng+ind'): Promise<Worker> {
  const existing = workerPool.get(ocrLang);
  if (existing) {
    // Refresh LRU order
    workerPool.delete(ocrLang);
    workerPool.set(ocrLang, existing);
    return existing;
  }

  // Evict oldest worker if cache exceeds cap to preserve memory
  if (workerPool.size >= MAX_CACHED_WORKERS) {
    const oldestKey = workerPool.keys().next().value;
    if (oldestKey) {
      const oldestPromise = workerPool.get(oldestKey);
      workerPool.delete(oldestKey);
      void oldestPromise?.then((w) => w.terminate()).catch(() => undefined);
    }
  }

  const created = createWorker(ocrLang).catch(async (err) => {
    workerPool.delete(ocrLang);
    if (ocrLang !== 'eng') {
      return getSharedWorker('eng');
    }
    throw err;
  });
  workerPool.set(ocrLang, created);
  return created;
}

export async function terminateOcrWorker(): Promise<void> {
  const entries = Array.from(workerPool.values());
  workerPool.clear();
  await Promise.all(
    entries.map((p) =>
      p
        .then((w) => w.terminate())
        .catch(() => undefined)
    )
  );
}

function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function medianChannel(values: number[]): number {
  if (values.length === 0) return 128;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.max(
    0,
    Math.min(sorted.length - 1, Math.floor(sorted.length * p))
  );
  return sorted[idx];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Normalizes light-on-dark crops to crisp dark-on-light grayscale for Tesseract OCR
 * so colored/dark posters achieve high OCR accuracy and exact line bounding boxes.
 */
async function prepareOcrBuffer(
  imageBuffer: Buffer,
  origW: number,
  origH: number
): Promise<{ prepBuf: Buffer; scale: number; pad: number }> {
  const { data: raw, info } = await sharp(imageBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const bgLums: number[] = [];
  const centerLums: number[] = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const lum = luma(raw[idx], raw[idx + 1], raw[idx + 2]);
      if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3) {
        bgLums.push(lum);
      } else if (x > w * 0.15 && x < w * 0.85 && y > h * 0.15 && y < h * 0.85) {
        centerLums.push(lum);
      }
    }
  }

  const bgLum = medianChannel(bgLums);
  centerLums.sort((a, b) => a - b);
  const brightTextOnDarkBg =
    bgLum < 120 && percentile(centerLums, 0.88) > bgLum + 35;

  const scale = origH < 85 ? 2 : 1;
  const pad = 16;

  let pipeline = sharp(imageBuffer);
  if (brightTextOnDarkBg) {
    pipeline = pipeline.negate({ alpha: false });
  }

  const prepBuf = await pipeline
    .resize(origW * scale, origH * scale)
    .extend({
      top: pad,
      bottom: pad,
      left: pad,
      right: pad,
      extendWith: 'copy',
    })
    .png()
    .toBuffer();

  return { prepBuf, scale, pad };
}

export function recognizeWithTesseract(
  imageBuffer: Buffer,
  ocrLang = 'eng+ind'
): Promise<TesseractOcrResult> {
  const run = async (): Promise<TesseractOcrResult> => {
    const meta = await sharp(imageBuffer).metadata();
    const origW = meta.width ?? 100;
    const origH = meta.height ?? 40;
    const { prepBuf, scale, pad } = await prepareOcrBuffer(
      imageBuffer,
      origW,
      origH
    );

    const worker = await getSharedWorker(ocrLang);
    const res = await Promise.race([
      worker.recognize(prepBuf, {}, { blocks: true, text: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Open-source OCR timeout')), 20_000)
      ),
    ]);

    const rawLines =
      res.data.blocks?.flatMap((b) => b.paragraphs.flatMap((p) => p.lines)) ?? [];

    const unscale = (v: number) =>
      Math.max(0, Math.round((v - pad) / scale));

    const lines: TesseractLine[] = rawLines
      .filter((line) => line.text.trim().length > 0)
      .map((line) => ({
        text: line.text.trim(),
        bbox: {
          x0: unscale(line.bbox.x0),
          y0: unscale(line.bbox.y0),
          x1: unscale(line.bbox.x1),
          y1: unscale(line.bbox.y1),
        },
        words: (line.words ?? [])
          .filter((w) => w.text.trim().length > 0)
          .map((w) => ({
            text: w.text.trim(),
            bbox: {
              x0: unscale(w.bbox.x0),
              y0: unscale(w.bbox.y0),
              x1: unscale(w.bbox.x1),
              y1: unscale(w.bbox.y1),
            },
          })),
      }));

    return {
      text: (res.data.text ?? '').trim(),
      lines,
    };
  };

  const chained = queueTail.then(run, run);
  queueTail = chained.catch(() => undefined);
  return chained;
}

/**
 * Estimates whether text is italic/oblique using a Shear Projection Histogram
 * combined with forward-vs-backward directional asymmetry (+s vs -s), so even
 * subtle 8-deg calligraphic italic serifs cleanly separate from upright fonts.
 */
function detectItalicShear(
  inkMask: Uint8Array,
  w: number,
  h: number,
  boxes: Array<{ x0: number; y0: number; x1: number; y1: number }>
): { isItalic: boolean; bestShear: number } {
  const uprightShears = [-0.04, 0.0, 0.04];
  const italicShears = [0.12, 0.16, 0.2, 0.24, 0.28, 0.32];

  const evalShearScore = (shear: number): number => {
    let totalEnergy = 0;
    for (const box of boxes) {
      const x0 = Math.max(0, Math.floor(box.x0));
      const y0 = Math.max(0, Math.floor(box.y0));
      const x1 = Math.min(w - 1, Math.ceil(box.x1));
      const y1 = Math.min(h - 1, Math.ceil(box.y1));
      const midY = (y0 + y1) / 2;
      const bw = x1 - x0 + 1;
      const pad = Math.ceil(Math.abs(shear) * (y1 - y0)) + 2;
      const bins = new Int32Array(bw + pad * 2);

      for (let y = y0; y <= y1; y++) {
        const shift = (y - midY) * shear;
        for (let x = x0; x <= x1; x++) {
          if (inkMask[y * w + x] === 1) {
            const sx = Math.round(x - x0 + shift) + pad;
            if (sx >= 0 && sx < bins.length) {
              bins[sx]++;
            }
          }
        }
      }

      for (let i = 0; i < bins.length; i++) {
        totalEnergy += bins[i] * bins[i];
      }
    }
    return totalEnergy;
  };

  let uprightPeak = 1;
  for (const s of uprightShears) {
    const score = evalShearScore(s);
    if (score > uprightPeak) uprightPeak = score;
  }

  let bestItalicScore = 0;
  let bestItalicShear = 0;
  let maxAsymmetry = 1;

  for (const s of italicShears) {
    const fwdScore = evalShearScore(s);
    const bwdScore = Math.max(1, evalShearScore(-s));
    const asym = fwdScore / bwdScore;
    if (asym > maxAsymmetry) {
      maxAsymmetry = asym;
      if (fwdScore > bestItalicScore) {
        bestItalicScore = fwdScore;
        bestItalicShear = s;
      }
    }
    if (fwdScore > bestItalicScore) {
      bestItalicScore = fwdScore;
      bestItalicShear = s;
    }
  }

  const isItalic =
    bestItalicScore > uprightPeak * 1.04 ||
    (maxAsymmetry >= 1.095 && bestItalicScore >= uprightPeak * 0.94);
  return {
    isItalic,
    bestShear: isItalic ? (bestItalicShear || 0.16) : 0,
  };
}

function mapStrokeRatioToWeight(strokeRatio: number): number {
  if (strokeRatio < 0.052) return 100; // Thin
  if (strokeRatio < 0.080) return 200; // Extra-Light
  if (strokeRatio < 0.110) return 300; // Light
  if (strokeRatio < 0.140) return 400; // Regular
  if (strokeRatio < 0.165) return 500; // Medium
  if (strokeRatio < 0.190) return 600; // Semi-Bold
  if (strokeRatio < 0.238) return 700; // Bold
  if (strokeRatio < 0.288) return 800; // Extra-Bold
  return 900; // Black
}

/**
 * Extracts accurate background color, core ink color, stroke-thickness font weight
 * (100 Thin .. 900 Black), italic slant, and font classification directly from pixels + OCR.
 */
export async function analyzeSelectionOpenSource(
  cropBase64: string,
  box: SelectionBox,
  imageWidth: number,
  imageHeight: number,
  ocrLanguage: OcrLanguageId = 'auto'
): Promise<SelectionAnalysisResult> {
  const cropBuf = Buffer.from(cropBase64, 'base64');
  const resolvedLang = resolveTesseractLangCode(ocrLanguage);
  const [{ data: raw, info }, ocr] = await Promise.all([
    sharp(cropBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    recognizeWithTesseract(cropBuf, resolvedLang),
  ]);

  const w = info.width;
  const h = info.height;

  // 1. Sample 3px border ring for true local background color
  const bgR: number[] = [];
  const bgG: number[] = [];
  const bgB: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x < 3 || x >= w - 3 || y < 3 || y >= h - 3) {
        const idx = (y * w + x) * 4;
        bgR.push(raw[idx]);
        bgG.push(raw[idx + 1]);
        bgB.push(raw[idx + 2]);
      }
    }
  }
  const medBgR = medianChannel(bgR);
  const medBgG = medianChannel(bgG);
  const medBgB = medianChannel(bgB);
  const backgroundColorHex = rgbToHex(medBgR, medBgG, medBgB);

  const scanBoxes =
    ocr.lines.length > 0
      ? ocr.lines.map((l) => l.bbox)
      : [
          {
            x0: Math.floor(w * 0.06),
            y0: Math.floor(h * 0.12),
            x1: Math.ceil(w * 0.94),
            y1: Math.ceil(h * 0.88),
          },
        ];

  // 2. Adaptive foreground contrast thresholding for ink mask & core ink color
  const contrastMap = new Float32Array(w * h);
  const candidateDists: number[] = [];

  for (const b of scanBoxes) {
    const x0 = Math.max(0, Math.floor(b.x0));
    const y0 = Math.max(0, Math.floor(b.y0));
    const x1 = Math.min(w - 1, Math.ceil(b.x1));
    const y1 = Math.min(h - 1, Math.ceil(b.y1));

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const idx = (y * w + x) * 4;
        const dist = colorDist(
          raw[idx],
          raw[idx + 1],
          raw[idx + 2],
          medBgR,
          medBgG,
          medBgB
        );
        contrastMap[y * w + x] = dist;
        if (dist > 24) {
          candidateDists.push(dist);
        }
      }
    }
  }

  candidateDists.sort((a, b) => a - b);
  const p92Contrast =
    candidateDists.length > 0 ? percentile(candidateDists, 0.92) : 60;
  const p97Contrast =
    candidateDists.length > 0 ? percentile(candidateDists, 0.97) : p92Contrast;
  // Core stroke threshold eliminates shadows/anti-aliasing halos from color sampling
  const strictInkThreshold = Math.max(32, p97Contrast * 0.84);
  const coreInkThreshold = Math.max(30, p92Contrast * 0.68);
  const maskInkThreshold = Math.max(24, p92Contrast * 0.40);

  const inkMask = new Uint8Array(w * h);
  const strictInkR: number[] = [];
  const strictInkG: number[] = [];
  const strictInkB: number[] = [];
  const coreInkR: number[] = [];
  const coreInkG: number[] = [];
  const coreInkB: number[] = [];

  for (const b of scanBoxes) {
    const x0 = Math.max(0, Math.floor(b.x0));
    const y0 = Math.max(0, Math.floor(b.y0));
    const x1 = Math.min(w - 1, Math.ceil(b.x1));
    const y1 = Math.min(h - 1, Math.ceil(b.y1));

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dist = contrastMap[y * w + x];
        if (dist >= maskInkThreshold) {
          inkMask[y * w + x] = 1;
        }
        if (dist >= strictInkThreshold) {
          const idx = (y * w + x) * 4;
          strictInkR.push(raw[idx]);
          strictInkG.push(raw[idx + 1]);
          strictInkB.push(raw[idx + 2]);
        }
        if (dist >= coreInkThreshold) {
          const idx = (y * w + x) * 4;
          coreInkR.push(raw[idx]);
          coreInkG.push(raw[idx + 1]);
          coreInkB.push(raw[idx + 2]);
        }
      }
    }
  }

  const finalInkR = strictInkR.length >= 16 ? strictInkR : coreInkR;
  const finalInkG = strictInkR.length >= 16 ? strictInkG : coreInkG;
  const finalInkB = strictInkR.length >= 16 ? strictInkB : coreInkB;

  const textColorHex =
    finalInkR.length > 0
      ? rgbToHex(
          medianChannel(finalInkR),
          medianChannel(finalInkG),
          medianChannel(finalInkB)
        )
      : luma(medBgR, medBgG, medBgB) > 130
      ? '#1B1C19'
      : '#FFFFFF';

  // 3. Measure cap-height, case normalization, fontSizePx, and line-height
  const originalText = ocr.text || box.originalText || '';
  const lineCount = Math.max(1, ocr.lines.length);

  let rawLineBoxHeight = h * 0.45;
  if (ocr.lines.length > 0) {
    const lineHeights = ocr.lines
      .map((l) => Math.max(8, l.bbox.y1 - l.bbox.y0))
      .sort((a, b) => a - b);
    rawLineBoxHeight = lineHeights[Math.floor(lineHeights.length / 2)];
  } else {
    let minInkY = h;
    let maxInkY = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (inkMask[y * w + x] === 1) {
          if (y < minInkY) minInkY = y;
          if (y > maxInkY) maxInkY = y;
        }
      }
    }
    if (maxInkY > minInkY) {
      rawLineBoxHeight = maxInkY - minInkY + 1;
    }
  }

  const hasLowercase = /[a-z]/.test(originalText);
  const hasDescender = /[gjpqy]/.test(originalText);
  const hasAscenderOrCap = /[A-Z0-9bdfhklt]/.test(originalText);
  // Mixed-case lines with ascenders + descenders span ~1.35x cap-height vertically
  const capNormalization =
    hasLowercase && hasDescender && hasAscenderOrCap
      ? 0.74
      : hasLowercase && hasAscenderOrCap
      ? 0.88
      : 1.0;
  const avgCapHeight = Math.max(8, rawLineBoxHeight * capNormalization);
  const fontSizePx = Math.max(10, Math.min(320, Math.round(avgCapHeight / 0.72)));

  let lineHeight = 1.18;
  if (ocr.lines.length >= 2) {
    const gaps: number[] = [];
    for (let i = 1; i < ocr.lines.length; i++) {
      const delta = ocr.lines[i].bbox.y0 - ocr.lines[i - 1].bbox.y0;
      if (delta > 0) gaps.push(delta / fontSizePx);
    }
    if (gaps.length > 0) {
      const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      lineHeight = Math.max(0.95, Math.min(2.2, Math.round(avgGap * 100) / 100));
    }
  }

  // 4. Alignment detection
  let alignment: 'left' | 'center' | 'right' = 'center';
  if (ocr.lines.length > 0) {
    const avgLeftGap =
      ocr.lines.reduce((acc, l) => acc + l.bbox.x0, 0) / ocr.lines.length;
    const avgRightGap =
      ocr.lines.reduce((acc, l) => acc + (w - l.bbox.x1), 0) / ocr.lines.length;
    if (Math.abs(avgLeftGap - avgRightGap) <= w * 0.14) {
      alignment = 'center';
    } else if (avgRightGap < avgLeftGap * 0.65) {
      alignment = 'right';
    } else {
      alignment = 'left';
    }
  }

  const detectedScript = detectTextScript(originalText);
  const noCaseDistinction = hasNoCaseDistinctionScript(detectedScript);
  const allCaps =
    !noCaseDistinction &&
    /\p{Lu}/u.test(originalText) &&
    originalText === originalText.toUpperCase();

  // 5. Italic shear detection + horizontal stroke-run weight analysis (100 Thin .. 900 Black)
  const { isItalic, bestShear } = detectItalicShear(inkMask, w, h, scanBoxes);

  const strokeRuns: number[] = [];
  for (const b of scanBoxes) {
    const x0 = Math.max(0, Math.floor(b.x0));
    const y0 = Math.max(0, Math.floor(b.y0));
    const x1 = Math.min(w - 1, Math.ceil(b.x1));
    const y1 = Math.min(h - 1, Math.ceil(b.y1));
    const bandStart = Math.round(y0 + (y1 - y0) * 0.24);
    const bandEnd = Math.round(y0 + (y1 - y0) * 0.76);

    for (let y = bandStart; y <= bandEnd; y++) {
      let run = 0;
      for (let x = x0; x <= x1; x++) {
        if (inkMask[y * w + x] === 1) {
          run++;
        } else if (run > 0) {
          if (run <= avgCapHeight * 0.44) {
            strokeRuns.push(run);
          }
          run = 0;
        }
      }
      if (run > 0 && run <= avgCapHeight * 0.44) {
        strokeRuns.push(run);
      }
    }
  }

  strokeRuns.sort((a, b) => a - b);

  // Stroke contrast variance separates modulated serifs from uniform sans-serif stems
  const thinP15 = Math.max(1, percentile(strokeRuns, 0.15));
  const thickP80 = Math.max(thinP15, percentile(strokeRuns, 0.8));
  const strokeContrast = thickP80 / thinP15;

  const slantFactor = isItalic ? 1 / Math.sqrt(1 + bestShear * bestShear) : 1;
  // On high-contrast Didone serifs, use p68 so thin hairline crossbars don't under-report main stem weight
  const stemPercentile = strokeContrast >= 2.15 ? 0.68 : 0.48;
  const stemWidthPx =
    strokeRuns.length > 0
      ? percentile(strokeRuns, stemPercentile) * slantFactor
      : avgCapHeight * 0.12;
  const strokeRatio = stemWidthPx / Math.max(8, avgCapHeight);
  const weight = mapStrokeRatioToWeight(strokeRatio);

  // 6. Glyph aspect ratio & classification (Display / Serif / Mono / Sans)
  const words = ocr.lines.flatMap((l) => l.words);
  let avgCharAspect = 0.85;
  if (words.length > 0) {
    const ratios: number[] = [];
    for (const wd of words) {
      const chars = Math.max(1, wd.text.length);
      const cw = (wd.bbox.x1 - wd.bbox.x0) / chars;
      const ch = Math.max(8, (wd.bbox.y1 - wd.bbox.y0) * capNormalization);
      ratios.push(cw / ch);
    }
    avgCharAspect = ratios.reduce((a, b) => a + b, 0) / ratios.length;
  }

  const condensedThreshold = hasLowercase ? 0.67 : 0.72;
  const serifContrastMin = hasLowercase ? 2.1 : 1.52;
  let classification: FontClassification = 'sans';
  let primaryName = 'DM Sans';
  let confidence = 0.8;

  if (avgCharAspect < condensedThreshold && !isItalic && !noCaseDistinction) {
    classification = 'display';
    primaryName = 'Oswald';
    confidence = 0.84;
  } else if (strokeContrast >= serifContrastMin) {
    classification = 'serif';
    primaryName = strokeContrast >= 2.2 ? 'Playfair Display' : 'Lora';
    confidence = 0.83;
  } else if (avgCharAspect >= 0.93 && !noCaseDistinction) {
    classification = 'sans';
    primaryName = 'Montserrat';
    confidence = 0.81;
  } else if (weight >= 600 && avgCharAspect >= 0.84 && !noCaseDistinction) {
    classification = 'sans';
    primaryName = 'Plus Jakarta Sans';
    confidence = 0.78;
  } else {
    classification = 'sans';
    primaryName = 'DM Sans';
    confidence = 0.80;
  }

  // Upgrade matched font candidate if detected text uses Cyrillic/Vietnamese/Arabic/CJK/Thai/Indic script
  const scriptFamily = getScriptPreferredFontFamily(detectedScript, classification);
  const effectivePrimaryName =
    detectedScript === 'cyrillic' || detectedScript === 'vietnamese'
      ? scriptFamily ?? primaryName
      : primaryName;

  const matched = matchFontCandidate(effectivePrimaryName, classification, confidence);
  const displayMatchedName =
    scriptFamily &&
    detectedScript !== 'cyrillic' &&
    detectedScript !== 'vietnamese'
      ? scriptFamily
      : matched.matchedFamily;

  const quadCorners: SelectionAnalysisResult['quadCorners'] = [
    { xPct: box.leftPct, yPct: box.topPct },
    { xPct: Math.min(100, box.leftPct + box.widthPct), yPct: box.topPct },
    {
      xPct: Math.min(100, box.leftPct + box.widthPct),
      yPct: Math.min(100, box.topPct + box.heightPct),
    },
    { xPct: box.leftPct, yPct: Math.min(100, box.topPct + box.heightPct) },
  ];

  void imageWidth;
  void imageHeight;

  return {
    selectionId: box.id,
    originalText,
    lineCount,
    fontCandidates: [
      {
        name: displayMatchedName,
        confidence,
        matchedGoogleFont: matched.matchedFamily,
        isApproximate: matched.isApproximate,
      },
      {
        name: matched.freeAlternatives[0] ?? 'Montserrat',
        confidence: 0.64,
        matchedGoogleFont: matched.freeAlternatives[0] ?? 'Montserrat',
        isApproximate: true,
      },
      {
        name: matched.freeAlternatives[1] ?? 'Lora',
        confidence: 0.54,
        matchedGoogleFont: matched.freeAlternatives[1] ?? 'Lora',
        isApproximate: true,
      },
    ],
    matchedFontFamily: matched.matchedFamily,
    isApproximate: matched.isApproximate,
    freeAlternatives: matched.freeAlternatives,
    classification,
    weight,
    italic: isItalic,
    allCaps,
    letterSpacingEm: allCaps ? 0.03 : 0,
    lineHeight,
    fontSizePx,
    textColorHex,
    backgroundColorHex,
    alignment,
    quadCorners,
  };
}

function parseInstructionStrings(instruction: string): {
  targetText: string;
  replacementText: string;
} | null {
  const patterns = [
    /(?:change|replace|swap|edit|ubah|ubahlah|ganti|gantikan|tukar|cambia|reemplaza|remplace|remplacer|ersetze|ändern|استبدل|غير|変更|替换|변경|바꿔)\s+["'“「『]([^"'”」』]+)["'”」』]\s+(?:to|with|into|menjadi|ke|jadi|dengan|a|por|en|zu|إلى|إلي|を|成|为|로|으로|->|=>)\s+["'“「『]([^"'”」』]+)["'”」』]/i,
    /["'“「『]([^"'”」』]+)["'”」』]\s*(?:->|=>|to|jadi|menjadi|ke|a|por|en|إلى|を|成|로|으로)\s*["'“「『]([^"'”」』]+)["'”」』]/i,
    /(?:change|replace|swap|edit|ubah|ubahlah|ganti|gantikan|tukar|cambia|reemplaza|remplace|ersetze|استبدل|غير)\s+(.+?)\s+(?:to|with|into|menjadi|ke|jadi|dengan|a|por|en|zu|إلى)\s+(.+)$/i,
  ];

  for (const regex of patterns) {
    const match = instruction.trim().match(regex);
    if (match && match[1] && match[2]) {
      return {
        targetText: match[1].replace(/^["'“「『]|["'”」』]$/g, '').trim(),
        replacementText: match[2].replace(/^["'“「『]|["'”」』]$/g, '').trim(),
      };
    }
  }
  return null;
}

export async function locateInstructionOpenSource(
  fullImageBuffer: Buffer,
  imgW: number,
  imgH: number,
  instruction: string,
  ocrLanguage: OcrLanguageId = 'auto'
): Promise<{
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  originalText: string;
  replacementText: string;
}> {
  const parsed = parseInstructionStrings(instruction);
  if (!parsed) {
    throw new Error(
      'Format instruksi tidak dikenali. Contoh: Ganti "PROMO" menjadi "DISKON" atau Change "WINTER" to "SPRING", atau gambar kotak langsung di gambar.'
    );
  }

  const resolvedLang = resolveTesseractLangCode(ocrLanguage);
  const ocr = await recognizeWithTesseract(fullImageBuffer, resolvedLang);
  const allWords = ocr.lines.flatMap((l) => l.words);
  const targetCompact = parsed.targetText
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
  const targetTokens = parsed.targetText
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (allWords.length === 0 || (targetTokens.length === 0 && !targetCompact)) {
    throw new Error(
      'Could not locate that text automatically. Try drawing a box directly over the text.'
    );
  }

  let bestSpan: TesseractWord[] | null = null;
  let bestScore = 0;

  for (let i = 0; i < allWords.length; i++) {
    for (
      let len = 1;
      len <= Math.min(Math.max(targetTokens.length + 2, 10), allWords.length - i);
      len++
    ) {
      const slice = allWords.slice(i, i + len);
      const normSlice = slice
        .map((w) => w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''))
        .filter(Boolean);

      const joinedSlice = normSlice.join('');
      if (targetCompact && joinedSlice === targetCompact) {
        bestScore = 1;
        bestSpan = slice;
        break;
      }

      const hits = targetTokens.filter((t) => normSlice.includes(t)).length;
      const wordScore = hits / Math.max(targetTokens.length, normSlice.length);
      if (wordScore > bestScore) {
        bestScore = wordScore;
        bestSpan = slice;
      }
    }
    if (bestScore === 1) break;
  }

  if (!bestSpan || bestScore < 0.5) {
    throw new Error(
      `Could not find "${parsed.targetText}" on the image. Try selecting the matching text language or drawing a box directly.`
    );
  }

  const minX = Math.min(...bestSpan.map((w) => w.bbox.x0));
  const minY = Math.min(...bestSpan.map((w) => w.bbox.y0));
  const maxX = Math.max(...bestSpan.map((w) => w.bbox.x1));
  const maxY = Math.max(...bestSpan.map((w) => w.bbox.y1));

  const padX = Math.max(6, (maxX - minX) * 0.08);
  const padY = Math.max(4, (maxY - minY) * 0.14);

  const leftPct = Math.max(0, ((minX - padX) / imgW) * 100);
  const topPct = Math.max(0, ((minY - padY) / imgH) * 100);
  const widthPct = Math.min(100 - leftPct, ((maxX - minX + padX * 2) / imgW) * 100);
  const heightPct = Math.min(100 - topPct, ((maxY - minY + padY * 2) / imgH) * 100);

  return {
    leftPct: Math.round(leftPct * 10) / 10,
    topPct: Math.round(topPct * 10) / 10,
    widthPct: Math.max(2, Math.round(widthPct * 10) / 10),
    heightPct: Math.max(2, Math.round(heightPct * 10) / 10),
    originalText: bestSpan.map((w) => w.text).join(' '),
    replacementText: parsed.replacementText,
  };
}
