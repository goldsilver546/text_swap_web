import { createCanvas } from '@napi-rs/canvas';
import sharp from 'sharp';
import {
  applyHomography,
  computeHomography,
  warpRgbaPatchToQuad,
  type QuadPoints,
} from '../lib/homography.ts';
import { planSelectionTextLayout, type PixelRect, type TextLayoutPlan } from '../lib/textLayout.ts';
import type { FontClassification } from '../lib/fontCatalog.ts';
import {
  detectTextScript,
  hasNoCaseDistinctionScript,
  hasRtlCharacters,
} from '../lib/languageSupport.ts';
import { inpaintMaskExemplar, tryOpenSourceHfInpaint } from './inpaintEngine.ts';
import {
  measureLineWidthWithCanvas,
  resolveCanvasFontVariant,
} from './openSourceFonts.ts';

export interface SelectionRenderStyle {
  fontFamily: string;
  classification: FontClassification;
  weight: number;
  italic: boolean;
  allCaps: boolean;
  letterSpacingEm: number;
  lineHeight: number;
  fontSizePx: number;
  textColorHex: string;
  backgroundColorHex: string;
  alignment: 'left' | 'center' | 'right';
  quadCorners: [
    { xPct: number; yPct: number },
    { xPct: number; yPct: number },
    { xPct: number; yPct: number },
    { xPct: number; yPct: number },
  ];
}

export async function getImageDimensions(
  imageBuffer: Buffer
): Promise<{ width: number; height: number }> {
  const meta = await sharp(imageBuffer).metadata();
  if (!meta.width || !meta.height) {
    throw new Error('Could not read image dimensions.');
  }
  return { width: meta.width, height: meta.height };
}

export async function cropRegionToPngBase64(
  imageBuffer: Buffer,
  leftPct: number,
  topPct: number,
  widthPct: number,
  heightPct: number
): Promise<{ cropBase64: string; imgW: number; imgH: number; rect: PixelRect }> {
  const { width: imgW, height: imgH } = await getImageDimensions(imageBuffer);
  const left = Math.max(0, Math.min(imgW - 4, Math.round((leftPct / 100) * imgW)));
  const top = Math.max(0, Math.min(imgH - 4, Math.round((topPct / 100) * imgH)));
  const width = Math.max(4, Math.min(imgW - left, Math.round((widthPct / 100) * imgW)));
  const height = Math.max(4, Math.min(imgH - top, Math.round((heightPct / 100) * imgH)));

  const cropBuf = await sharp(imageBuffer)
    .extract({ left, top, width, height })
    .png()
    .toBuffer();

  return {
    cropBase64: cropBuf.toString('base64'),
    imgW,
    imgH,
    rect: { left, top, width, height },
  };
}

function drawTextWithTracking(
  ctx: ReturnType<ReturnType<typeof createCanvas>['getContext']>,
  text: string,
  anchorX: number,
  y: number,
  alignment: 'left' | 'center' | 'right',
  trackingPx: number,
  syntheticShear = 0,
  syntheticBoldLineWidth = 0
) {
  ctx.save();
  const isRtl = hasRtlCharacters(text);
  const script = detectTextScript(text);
  // Arabic, Hebrew, Thai, and Devanagari rely on ligatures/combining marks that must not be split per char
  const keepConnected =
    isRtl || script === 'thai' || script === 'devanagari';

  ctx.direction = isRtl ? 'rtl' : 'ltr';

  if (syntheticShear !== 0) {
    ctx.translate(anchorX, y);
    ctx.transform(1, 0, -syntheticShear, 1, 0, 0);
    ctx.translate(-anchorX, -y);
  }

  const paintLine = (str: string, px: number, py: number) => {
    if (syntheticBoldLineWidth > 0) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = syntheticBoldLineWidth;
      ctx.strokeText(str, px, py);
    }
    ctx.fillText(str, px, py);
  };

  if (keepConnected || Math.abs(trackingPx) < 0.25) {
    ctx.textAlign = alignment;
    paintLine(text, anchorX, y);
    ctx.restore();
    return;
  }

  const chars = Array.from(text);
  const totalW =
    chars.reduce((acc, ch) => acc + ctx.measureText(ch).width, 0) +
    Math.max(0, chars.length - 1) * trackingPx;

  let cursorX = anchorX;
  if (alignment === 'center') cursorX = anchorX - totalW / 2;
  else if (alignment === 'right') cursorX = anchorX - totalW;

  ctx.textAlign = 'left';
  for (const ch of chars) {
    paintLine(ch, cursorX, y);
    cursorX += ctx.measureText(ch).width + trackingPx;
  }
  ctx.restore();
}

function rasterizeTextPatchWithCanvas(
  plan: TextLayoutPlan,
  style: SelectionRenderStyle
): { data: Uint8ClampedArray; width: number; height: number } {
  const patchW = Math.max(16, Math.round(plan.renderBox.width));
  const patchH = Math.max(16, Math.round(plan.renderBox.height));

  const canvas = createCanvas(patchW, patchH);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, patchW, patchH);

  const sampleText = plan.lines.join('\n');
  const variant = resolveCanvasFontVariant(
    style.fontFamily,
    style.weight,
    style.italic,
    sampleText,
    style.classification
  );
  const syntheticShear = style.italic && !variant.matchedNativeItalic ? 0.21 : 0;
  const syntheticBoldLineWidth = variant.needsSyntheticBold
    ? Math.max(0.8, plan.fontSizePx * 0.032)
    : 0;

  ctx.font = `${plan.fontSizePx}px ${variant.fontStack}`;
  ctx.fillStyle = style.textColorHex;
  ctx.strokeStyle = style.textColorHex;
  ctx.textBaseline = 'alphabetic';

  const padX = Math.max(4, Math.round(patchW * 0.03));
  let anchorX = padX;
  if (style.alignment === 'center') {
    anchorX = Math.round(patchW / 2);
  } else if (style.alignment === 'right') {
    anchorX = patchW - padX;
  }

  const totalTextHeight = plan.lines.length * plan.lineHeightPx;
  const startY = Math.max(
    plan.fontSizePx * 0.85,
    (patchH - totalTextHeight) / 2 + plan.fontSizePx * 0.82
  );
  const trackingPx = plan.fontSizePx * style.letterSpacingEm;

  plan.lines.forEach((line, index) => {
    const y = startY + index * plan.lineHeightPx;
    drawTextWithTracking(
      ctx,
      line,
      anchorX,
      y,
      style.alignment,
      trackingPx,
      syntheticShear,
      syntheticBoldLineWidth
    );
  });

  const imgData = ctx.getImageData(0, 0, patchW, patchH);
  return { data: imgData.data, width: patchW, height: patchH };
}

function buildDestinationQuadPx(
  style: SelectionRenderStyle,
  plan: TextLayoutPlan,
  origBoxPx: PixelRect,
  imgW: number,
  imgH: number
): QuadPoints {
  const q = style.quadCorners.map((pt) => ({
    x: (pt.xPct / 100) * imgW,
    y: (pt.yPct / 100) * imgH,
  }));

  const xs = q.map((p) => p.x);
  const ys = q.map((p) => p.y);
  const qW = Math.max(...xs) - Math.min(...xs);
  const qH = Math.max(...ys) - Math.min(...ys);
  if (qW < 8 || qH < 8) {
    return [
      { x: plan.renderBox.left, y: plan.renderBox.top },
      { x: plan.renderBox.left + plan.renderBox.width, y: plan.renderBox.top },
      {
        x: plan.renderBox.left + plan.renderBox.width,
        y: plan.renderBox.top + plan.renderBox.height,
      },
      { x: plan.renderBox.left, y: plan.renderBox.top + plan.renderBox.height },
    ];
  }

  const quad: QuadPoints = [q[0], q[1], q[2], q[3]];
  if (plan.expandedDownward && origBoxPx.height > 0) {
    const ratio = plan.renderBox.height / origBoxPx.height;
    const unitSrc: QuadPoints = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const H = computeHomography(unitSrc, quad);
    quad[2] = applyHomography(H, { x: 1, y: ratio });
    quad[3] = applyHomography(H, { x: 0, y: ratio });
  }

  return quad;
}

export interface RenderedEditOutput {
  outputBuffer: Buffer;
  plans: Array<{ selectionId: string; plan: TextLayoutPlan }>;
  expandedMaskBoxes: PixelRect[];
  inpaintEngineUsed: 'huggingface-sdxl' | 'open-source-exemplar';
  outputWidth: number;
  outputHeight: number;
}

export async function renderSelectionsIntoImage(
  originalBuffer: Buffer,
  items: Array<{
    selectionId: string;
    boxPct: { leftPct: number; topPct: number; widthPct: number; heightPct: number };
    replacementText: string;
    style: SelectionRenderStyle;
  }>,
  contrastBoost = 0,
  format: 'png' | 'jpeg' | 'webp' = 'png',
  targetLongEdge?: number
): Promise<RenderedEditOutput> {
  const { data: origRaw, info } = await sharp(originalBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Support target export resolution scaling: upscale background cleanly with lanczos3
  // while re-rendering vector text sharply at the target resolution
  const scaleRatio =
    targetLongEdge && Math.max(info.width, info.height) > 0
      ? targetLongEdge / Math.max(info.width, info.height)
      : 1;

  let workingSourceBuffer = originalBuffer;
  let scaledOrigRaw = origRaw;
  let imgW = info.width;
  let imgH = info.height;

  if (Math.abs(scaleRatio - 1) > 0.02) {
    imgW = Math.max(16, Math.round(info.width * scaleRatio));
    imgH = Math.max(16, Math.round(info.height * scaleRatio));
    const resized = await sharp(originalBuffer)
      .resize(imgW, imgH, { kernel: 'lanczos3' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    scaledOrigRaw = resized.data;
    workingSourceBuffer = await sharp(Buffer.from(scaledOrigRaw), {
      raw: { width: imgW, height: imgH, channels: 4 },
    })
      .png()
      .toBuffer();
  }

  const boxesPx: PixelRect[] = items.map((item) => ({
    left: Math.round((item.boxPct.leftPct / 100) * imgW),
    top: Math.round((item.boxPct.topPct / 100) * imgH),
    width: Math.max(8, Math.round((item.boxPct.widthPct / 100) * imgW)),
    height: Math.max(8, Math.round((item.boxPct.heightPct / 100) * imgH)),
  }));

  const plans: Array<{ selectionId: string; plan: TextLayoutPlan }> = [];
  const expandedMaskBoxes: PixelRect[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const boxPx = boxesPx[i];
    const otherBoxes = boxesPx.filter((_, idx) => idx !== i);

    const replacementScript = detectTextScript(item.replacementText);
    const disableAllCapsForScript = hasNoCaseDistinctionScript(replacementScript);
    const effectiveTracking =
      replacementScript === 'arabic' ||
      replacementScript === 'hebrew' ||
      replacementScript === 'thai' ||
      replacementScript === 'devanagari'
        ? 0
        : item.style.letterSpacingEm;

    const plan = planSelectionTextLayout({
      box: boxPx,
      newText: item.replacementText,
      originalFontSizePx: item.style.fontSizePx * scaleRatio,
      lineHeight: item.style.lineHeight,
      alignment: item.style.alignment,
      classification: item.style.classification,
      weight: item.style.weight,
      italic: item.style.italic,
      letterSpacingEm: effectiveTracking,
      allCaps: disableAllCapsForScript ? false : item.style.allCaps,
      otherBoxes,
      imageWidth: imgW,
      imageHeight: imgH,
      measureWidthFn: (line, sizePx) =>
        measureLineWidthWithCanvas(
          line,
          item.style.fontFamily,
          sizePx,
          item.style.weight,
          item.style.italic,
          effectiveTracking,
          item.style.classification
        ),
    });

    plans.push({ selectionId: item.selectionId, plan });
    if (plan.collisionDetected) {
      return {
        outputBuffer: originalBuffer,
        plans,
        expandedMaskBoxes,
        inpaintEngineUsed: 'open-source-exemplar',
        outputWidth: imgW,
        outputHeight: imgH,
      };
    }
    expandedMaskBoxes.push(plan.expandedMaskBox);
  }

  // Try optional free open-source Hugging Face SDXL inpainting if HF_TOKEN is configured
  let workingRgba = new Uint8Array(scaledOrigRaw);
  let inpaintEngineUsed: RenderedEditOutput['inpaintEngineUsed'] =
    'open-source-exemplar';

  const hfBuf = await tryOpenSourceHfInpaint(
    workingSourceBuffer,
    expandedMaskBoxes,
    imgW,
    imgH
  );
  if (hfBuf) {
    const { data: hfRaw } = await sharp(hfBuf)
      .resize(imgW, imgH)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    workingRgba = new Uint8Array(hfRaw);
    inpaintEngineUsed = 'huggingface-sdxl';
  } else {
    for (const maskBox of expandedMaskBoxes) {
      inpaintMaskExemplar(workingRgba, imgW, imgH, maskBox);
    }
  }

  // Render wrapped typography with open-source @fontsource fonts & warp via homography
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const boxPx = boxesPx[i];
    const { plan } = plans[i];
    const maskBox = plan.expandedMaskBox;

    const patch = rasterizeTextPatchWithCanvas(plan, item.style);
    const dstQuad = buildDestinationQuadPx(item.style, plan, boxPx, imgW, imgH);
    const warpedPatch = warpRgbaPatchToQuad(
      patch.data,
      patch.width,
      patch.height,
      imgW,
      imgH,
      dstQuad
    );

    const xStart = Math.max(0, maskBox.left);
    const yStart = Math.max(0, maskBox.top);
    const xEnd = Math.min(imgW - 1, maskBox.left + maskBox.width - 1);
    const yEnd = Math.min(imgH - 1, maskBox.top + maskBox.height - 1);

    const inkOpacityBoost = contrastBoost > 0 ? 1 : 0.94;

    for (let y = yStart; y <= yEnd; y++) {
      for (let x = xStart; x <= xEnd; x++) {
        const idx = (y * imgW + x) * 4;
        const alpha = Math.min(1, (warpedPatch[idx + 3] / 255) * inkOpacityBoost);
        if (alpha <= 0.01) continue;

        for (let c = 0; c < 3; c++) {
          const bg = workingRgba[idx + c];
          const fg = warpedPatch[idx + c];
          const blended = bg * (1 - alpha) + fg * alpha;
          workingRgba[idx + c] = Math.max(0, Math.min(255, Math.round(blended)));
        }
      }
    }
  }

  // Strictly restore every pixel outside ALL expandedMaskBoxes from scaledOrigRaw
  for (let y = 0; y < imgH; y++) {
    for (let x = 0; x < imgW; x++) {
      const insideAnyMask = expandedMaskBoxes.some(
        (m) =>
          x >= m.left &&
          x < m.left + m.width &&
          y >= m.top &&
          y < m.top + m.height
      );
      if (!insideAnyMask) {
        const idx = (y * imgW + x) * 4;
        workingRgba[idx] = scaledOrigRaw[idx];
        workingRgba[idx + 1] = scaledOrigRaw[idx + 1];
        workingRgba[idx + 2] = scaledOrigRaw[idx + 2];
        workingRgba[idx + 3] = scaledOrigRaw[idx + 3];
      }
    }
  }

  const rawBuffer = await sharp(Buffer.from(workingRgba), {
    raw: { width: imgW, height: imgH, channels: 4 },
  })
    .png()
    .toBuffer();

  const outputBuffer = await encodeBufferWithAiMetadata(rawBuffer, format);

  return {
    outputBuffer,
    plans,
    expandedMaskBoxes,
    inpaintEngineUsed,
    outputWidth: imgW,
    outputHeight: imgH,
  };
}

export const RESOLUTION_LONG_EDGE: Record<
  'original' | 'hd' | 'fullhd' | '4k',
  number | undefined
> = {
  original: undefined,
  hd: 1280,
  fullhd: 1920,
  '4k': 3840,
};

export async function encodeBufferWithAiMetadata(
  inputBuffer: Buffer,
  format: 'png' | 'jpeg' | 'webp' = 'png',
  resolution: 'original' | 'hd' | 'fullhd' | '4k' = 'original'
): Promise<Buffer> {
  const meta = await sharp(inputBuffer).metadata();
  const origW = meta.width ?? 100;
  const origH = meta.height ?? 100;
  const longEdge = RESOLUTION_LONG_EDGE[resolution];

  let pipeline = sharp(inputBuffer);
  if (longEdge && Math.max(origW, origH) > 0) {
    const ratio = longEdge / Math.max(origW, origH);
    const targetW = Math.max(16, Math.round(origW * ratio));
    const targetH = Math.max(16, Math.round(origH * ratio));
    pipeline = pipeline.resize(targetW, targetH, { kernel: 'lanczos3' });
  }

  pipeline = pipeline.withMetadata({
    exif: {
      IFD0: {
        Software: 'TextSwap AI',
        ImageDescription: 'edited with AI - Content Credentials provenance',
        Artist: 'TextSwap AI Editor',
      },
    },
  });

  if (format === 'jpeg') {
    return pipeline.jpeg({ quality: 92, mozjpeg: true }).toBuffer();
  }
  if (format === 'webp') {
    return pipeline.webp({ quality: 92 }).toBuffer();
  }
  return pipeline.png().toBuffer();
}

