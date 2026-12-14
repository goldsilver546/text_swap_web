import { estimateCharAdvancePx, type FontClassification } from './fontCatalog.ts';
import { isCjkOrThaiText } from './languageSupport.ts';

export interface PixelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TextLayoutInput {
  box: PixelRect;
  newText: string;
  originalFontSizePx: number;
  lineHeight: number;
  alignment: 'left' | 'center' | 'right';
  classification: FontClassification;
  weight: number;
  italic: boolean;
  letterSpacingEm: number;
  allCaps: boolean;
  otherBoxes: PixelRect[];
  imageWidth: number;
  imageHeight: number;
  measureWidthFn?: (line: string, fontSizePx: number) => number;
}

export interface TextLayoutPlan {
  lines: string[];
  fontSizePx: number;
  lineHeightPx: number;
  usedScaleRatio: number;
  renderBox: PixelRect;
  expandedMaskBox: PixelRect;
  expandedDownward: boolean;
  collisionDetected: boolean;
  warning?: string;
  suggestedShortText?: string;
}

export function measureLineWidthPx(
  line: string,
  fontSizePx: number,
  classification: FontClassification,
  weight: number,
  letterSpacingEm: number
): number {
  let width = 0;
  for (let i = 0; i < line.length; i++) {
    width += estimateCharAdvancePx(
      line[i],
      fontSizePx,
      classification,
      weight,
      letterSpacingEm
    );
  }
  return width;
}

function tokenizeParagraphForWrap(
  para: string
): Array<{ text: string; joinWithSpace: boolean }> {
  if (!isCjkOrThaiText(para)) {
    return para
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => ({ text: word, joinWithSpace: true }));
  }

  // Use Intl.Segmenter for CJK/Thai without spaces while preserving spaces between Latin tokens
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
    const rawSegs = Array.from(segmenter.segment(para));
    const tokens: Array<{ text: string; joinWithSpace: boolean }> = [];
    let pendingSpace = false;

    for (const seg of rawSegs) {
      if (/^\s+$/.test(seg.segment)) {
        pendingSpace = true;
        continue;
      }
      tokens.push({
        text: seg.segment,
        joinWithSpace: tokens.length > 0 && pendingSpace,
      });
      pendingSpace = false;
    }
    return tokens;
  }

  return Array.from(para).map((ch, idx) => ({
    text: ch,
    joinWithSpace: idx > 0 && ch === ' ',
  }));
}

export function wrapTextGreedy(
  text: string,
  maxWidthPx: number,
  fontSizePx: number,
  classification: FontClassification,
  weight: number,
  letterSpacingEm: number,
  allCaps: boolean,
  measureWidthFn?: (line: string, sizePx: number) => number
): string[] {
  const normalizedText = allCaps ? text.toUpperCase() : text;
  const paragraphs = normalizedText.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }

    const tokens = tokenizeParagraphForWrap(trimmed);
    let currentLine = '';

    for (const token of tokens) {
      if (!currentLine) {
        currentLine = token.text;
        continue;
      }

      const candidate = token.joinWithSpace
        ? `${currentLine} ${token.text}`
        : `${currentLine}${token.text}`;
      const candidateWidth = measureWidthFn
        ? measureWidthFn(candidate, fontSizePx)
        : measureLineWidthPx(
            candidate,
            fontSizePx,
            classification,
            weight,
            letterSpacingEm
          );

      if (candidateWidth <= maxWidthPx) {
        currentLine = candidate;
      } else {
        lines.push(currentLine);
        currentLine = token.text;
      }
    }

    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines.length > 0 ? lines : [''];
}

function rectsOverlap(a: PixelRect, b: PixelRect, margin = 4): boolean {
  return !(
    a.left + a.width + margin <= b.left ||
    b.left + b.width + margin <= a.left ||
    a.top + a.height + margin <= b.top ||
    b.top + b.height + margin <= a.top
  );
}

function suggestShorterText(
  text: string,
  maxLines: number,
  maxWidthPx: number,
  fontSizePx: number,
  classification: FontClassification,
  weight: number,
  letterSpacingEm: number,
  allCaps: boolean
): string {
  const tokens = tokenizeParagraphForWrap(text.trim());
  let best = tokens[0]?.text ?? '';

  for (let count = tokens.length - 1; count >= 1; count--) {
    const candidate = tokens
      .slice(0, count)
      .map((t, i) => (i > 0 && t.joinWithSpace ? ` ${t.text}` : t.text))
      .join('');
    const wrapped = wrapTextGreedy(
      candidate,
      maxWidthPx,
      fontSizePx,
      classification,
      weight,
      letterSpacingEm,
      allCaps
    );
    if (wrapped.length <= maxLines) {
      best = candidate;
      break;
    }
  }

  return best;
}

/**
 * Computes optimal word-wrapped lines and box geometry:
 * 1) Fit at original font size
 * 2) Strategy (a): shrink font size down to 85% of original
 * 3) Strategy (b): expand downward while space below is clear
 * 4) Strategy (c): detect collision & return warning + shorter text suggestion
 */
export function planSelectionTextLayout(input: TextLayoutInput): TextLayoutPlan {
  const padX = Math.max(4, Math.round(input.box.width * 0.03));
  const usableWidth = Math.max(20, input.box.width - padX * 2);

  // Try scales from 1.00 down to 0.85 in 0.03 steps
  const scales = [1.0, 0.97, 0.94, 0.91, 0.88, 0.85];

  const measureLongestLine = (linesToCheck: string[], fontSize: number): number => {
    let maxW = 0;
    for (const ln of linesToCheck) {
      const w = input.measureWidthFn
        ? input.measureWidthFn(ln, fontSize)
        : measureLineWidthPx(
            ln,
            fontSize,
            input.classification,
            input.weight,
            input.letterSpacingEm
          );
      if (w > maxW) maxW = w;
    }
    return maxW;
  };

  for (const scale of scales) {
    const candidateFontSize = Math.max(10, input.originalFontSizePx * scale);
    const lineHeightPx = candidateFontSize * input.lineHeight;
    const lines = wrapTextGreedy(
      input.newText,
      usableWidth,
      candidateFontSize,
      input.classification,
      input.weight,
      input.letterSpacingEm,
      input.allCaps,
      input.measureWidthFn
    );
    const requiredHeight = lines.length * lineHeightPx;
    const maxLineWidth = measureLongestLine(lines, candidateFontSize);

    if (requiredHeight <= input.box.height * 1.04 && maxLineWidth <= usableWidth * 1.02) {
      const maskPad = Math.max(4, Math.round(candidateFontSize * 0.15));
      const expandedMaskBox: PixelRect = {
        left: Math.max(0, Math.round(input.box.left - maskPad)),
        top: Math.max(0, Math.round(input.box.top - maskPad)),
        width: Math.min(
          input.imageWidth - Math.max(0, Math.round(input.box.left - maskPad)),
          Math.round(input.box.width + maskPad * 2)
        ),
        height: Math.min(
          input.imageHeight - Math.max(0, Math.round(input.box.top - maskPad)),
          Math.round(input.box.height + maskPad * 2)
        ),
      };

      return {
        lines,
        fontSizePx: candidateFontSize,
        lineHeightPx,
        usedScaleRatio: scale,
        renderBox: { ...input.box },
        expandedMaskBox,
        expandedDownward: false,
        collisionDetected: false,
      };
    }
  }

  // Strategy (b): Keep <= 85% font size (shrinking further only if a single word still exceeds usableWidth)
  let minFontSize = Math.max(10, input.originalFontSizePx * 0.85);
  let lines = wrapTextGreedy(
    input.newText,
    usableWidth,
    minFontSize,
    input.classification,
    input.weight,
    input.letterSpacingEm,
    input.allCaps,
    input.measureWidthFn
  );
  let longestWidth = measureLongestLine(lines, minFontSize);
  if (longestWidth > usableWidth && longestWidth > 0) {
    const widthFitRatio = (usableWidth * 0.96) / longestWidth;
    minFontSize = Math.max(10, minFontSize * widthFitRatio);
    lines = wrapTextGreedy(
      input.newText,
      usableWidth,
      minFontSize,
      input.classification,
      input.weight,
      input.letterSpacingEm,
      input.allCaps,
      input.measureWidthFn
    );
  }

  const lineHeightPx = minFontSize * input.lineHeight;
  const usedScaleRatio =
    Math.round((minFontSize / Math.max(1, input.originalFontSizePx)) * 100) / 100;

  const requiredHeight = Math.ceil(lines.length * lineHeightPx);
  const fitsOriginalHeight = requiredHeight <= input.box.height * 1.04;
  const expandedBox: PixelRect = {
    left: input.box.left,
    top: input.box.top,
    width: input.box.width,
    height: fitsOriginalHeight ? input.box.height : requiredHeight,
  };

  const hitsImageBottom = expandedBox.top + expandedBox.height > input.imageHeight - 4;
  const collidesOtherBox = input.otherBoxes.some((other) =>
    rectsOverlap(expandedBox, other, 6)
  );

  const maskPad = Math.max(4, Math.round(minFontSize * 0.15));
  const unionHeight = Math.max(input.box.height, expandedBox.height);
  const expandedMaskBox: PixelRect = {
    left: Math.max(0, Math.round(input.box.left - maskPad)),
    top: Math.max(0, Math.round(input.box.top - maskPad)),
    width: Math.min(
      input.imageWidth - Math.max(0, Math.round(input.box.left - maskPad)),
      Math.round(input.box.width + maskPad * 2)
    ),
    height: Math.min(
      input.imageHeight - Math.max(0, Math.round(input.box.top - maskPad)),
      Math.round(unionHeight + maskPad * 2)
    ),
  };

  if (hitsImageBottom || collidesOtherBox) {
    const maxNonCollidingLines = Math.max(1, Math.floor(input.box.height / lineHeightPx));
    const suggestedShortText = suggestShorterText(
      input.newText,
      maxNonCollidingLines,
      usableWidth,
      minFontSize,
      input.classification,
      input.weight,
      input.letterSpacingEm,
      input.allCaps
    );

    return {
      lines,
      fontSizePx: minFontSize,
      lineHeightPx,
      usedScaleRatio,
      renderBox: expandedBox,
      expandedMaskBox,
      expandedDownward: !fitsOriginalHeight,
      collisionDetected: true,
      warning: collidesOtherBox
        ? 'Replacement text overflows downward into another selected element even at 85% font scale.'
        : 'Replacement text extends past the bottom edge of the image even at 85% font scale.',
      suggestedShortText,
    };
  }

  return {
    lines,
    fontSizePx: minFontSize,
    lineHeightPx,
    usedScaleRatio,
    renderBox: expandedBox,
    expandedMaskBox,
    expandedDownward: !fitsOriginalHeight,
    collisionDetected: false,
  };
}
