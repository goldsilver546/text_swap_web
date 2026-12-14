import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import sharp from 'sharp';
import { parseAnalyzeModelJson } from './analysisSchema.ts';
import {
  applyHomography,
  computeHomography,
  invertHomography,
  type QuadPoints,
} from './homography.ts';
import { planSelectionTextLayout, wrapTextGreedy } from './textLayout.ts';
import {
  detectTextScript,
  inferTesseractLangFromText,
} from './languageSupport.ts';
import { CreditLedger, EDIT_COST_CREDITS } from '../server/creditLedger.ts';
import { renderSelectionsIntoImage } from '../server/imagePipeline.ts';
import { resolveCanvasFontVariant } from '../server/openSourceFonts.ts';
import {
  analyzeSelectionOpenSource,
  terminateOcrWorker,
} from '../server/openSourceVision.ts';

after(async () => {
  await terminateOcrWorker();
});

test('parseAnalyzeModelJson parses fenced JSON, validates schema, and flags approximate fonts', () => {
  const raw = `\`\`\`json
  {
    "originalText": "AUTUMN HARVEST",
    "lineCount": 2,
    "fontCandidates": [
      { "name": "Bespoke Editorial Serif", "confidence": 0.61 },
      { "name": "Playfair Display", "confidence": 0.58 },
      { "name": "Lora", "confidence": 0.51 }
    ],
    "classification": "serif",
    "weight": 700,
    "italic": false,
    "allCaps": true,
    "letterSpacingEm": 0.04,
    "lineHeight": 1.15,
    "fontSizePx": 48,
    "textColorHex": "#201A16",
    "backgroundColorHex": "#F5EFE6",
    "alignment": "center",
    "quadCorners": [
      { "xPct": 25, "yPct": 35 },
      { "xPct": 68, "yPct": 34.5 },
      { "xPct": 68.5, "yPct": 48 },
      { "xPct": 25.5, "yPct": 48.5 }
    ]
  }
  \`\`\``;

  const result = parseAnalyzeModelJson(raw, 'sel-1');
  assert.equal(result.selectionId, 'sel-1');
  assert.equal(result.originalText, 'AUTUMN HARVEST');
  assert.equal(result.fontCandidates.length, 3);
  assert.equal(result.classification, 'serif');
  assert.equal(result.isApproximate, true);
  assert.equal(result.matchedFontFamily, 'Playfair Display');
});

test('computeHomography and invertHomography map 4 corners accurately', () => {
  const src: QuadPoints = [
    { x: 0, y: 0 },
    { x: 200, y: 0 },
    { x: 200, y: 100 },
    { x: 0, y: 100 },
  ];
  const dst: QuadPoints = [
    { x: 100, y: 120 },
    { x: 320, y: 145 },
    { x: 310, y: 260 },
    { x: 92, y: 230 },
  ];

  const H = computeHomography(src, dst);
  const Hinv = invertHomography(H);

  for (let i = 0; i < 4; i++) {
    const mapped = applyHomography(H, src[i]);
    assert.ok(Math.abs(mapped.x - dst[i].x) < 1e-4);
    assert.ok(Math.abs(mapped.y - dst[i].y) < 1e-4);

    const roundTrip = applyHomography(Hinv, mapped);
    assert.ok(Math.abs(roundTrip.x - src[i].x) < 1e-4);
    assert.ok(Math.abs(roundTrip.y - src[i].y) < 1e-4);
  }
});

test('planSelectionTextLayout applies 85% font scale, downward expansion, and collision warnings', () => {
  // Case 1: Fits with 85% scale fallback
  const fitPlan = planSelectionTextLayout({
    box: { left: 100, top: 100, width: 220, height: 60 },
    newText: 'WINTER SOLSTICE SPECIAL',
    originalFontSizePx: 28,
    lineHeight: 1.15,
    alignment: 'center',
    classification: 'sans',
    weight: 700,
    italic: false,
    letterSpacingEm: 0,
    allCaps: false,
    otherBoxes: [],
    imageWidth: 800,
    imageHeight: 600,
  });
  assert.equal(fitPlan.collisionDetected, false);
  assert.ok(fitPlan.usedScaleRatio >= 0.85);

  // Case 2: Long text overflows downward into an empty region -> expands downward cleanly
  const expandedPlan = planSelectionTextLayout({
    box: { left: 100, top: 100, width: 160, height: 40 },
    newText: 'Fresh seasonal espresso roasted every single morning in small batches',
    originalFontSizePx: 24,
    lineHeight: 1.2,
    alignment: 'left',
    classification: 'sans',
    weight: 600,
    italic: false,
    letterSpacingEm: 0,
    allCaps: false,
    otherBoxes: [],
    imageWidth: 800,
    imageHeight: 600,
  });
  assert.equal(expandedPlan.expandedDownward, true);
  assert.equal(expandedPlan.collisionDetected, false);
  assert.ok(expandedPlan.expandedMaskBox.height > 40);

  // Case 3: Collides with another box below -> returns warning & shorter suggestion
  const collidedPlan = planSelectionTextLayout({
    box: { left: 100, top: 100, width: 160, height: 40 },
    newText: 'Fresh seasonal espresso roasted every single morning in small batches',
    originalFontSizePx: 24,
    lineHeight: 1.2,
    alignment: 'left',
    classification: 'sans',
    weight: 600,
    italic: false,
    letterSpacingEm: 0,
    allCaps: false,
    otherBoxes: [{ left: 95, top: 155, width: 180, height: 50 }],
    imageWidth: 800,
    imageHeight: 600,
  });
  assert.equal(collidedPlan.collisionDetected, true);
  assert.ok((collidedPlan.warning ?? '').length > 10);
  assert.ok((collidedPlan.suggestedShortText ?? '').length > 0);
});

test('CreditLedger charges 20 credits and refunds automatically on failure', () => {
  const ledger = new CreditLedger();
  const initial = ledger.getAccount('user-a');
  assert.equal(initial.creditsAvailable, 60);

  const charge = ledger.chargeForEdit('user-a', EDIT_COST_CREDITS);
  assert.equal(charge.ok, true);
  assert.equal(ledger.getAccount('user-a').creditsAvailable, 40);

  const refunded = ledger.refundForEdit('user-a', EDIT_COST_CREDITS);
  assert.equal(refunded, 60);

  // Drain credits and check insufficient guard
  ledger.chargeForEdit('user-a', 60);
  const failedCharge = ledger.chargeForEdit('user-a', EDIT_COST_CREDITS);
  assert.equal(failedCharge.ok, false);
});

test('renderSelectionsIntoImage keeps every pixel outside expanded mask unchanged', async () => {
  const width = 240;
  const height = 160;
  // Create a gradient/textured test PNG
  const raw = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      raw[idx] = (x + 40) % 255;
      raw[idx + 1] = (y + 80) % 255;
      raw[idx + 2] = 210;
      raw[idx + 3] = 255;
    }
  }
  const origPng = await sharp(raw, {
    raw: { width, height, channels: 4 },
  })
    .png()
    .toBuffer();

  const rendered = await renderSelectionsIntoImage(origPng, [
    {
      selectionId: 's1',
      boxPct: { leftPct: 25, topPct: 30, widthPct: 50, heightPct: 25 },
      replacementText: 'HELLO',
      style: {
        fontFamily: 'DM Sans',
        classification: 'sans',
        weight: 700,
        italic: false,
        allCaps: true,
        letterSpacingEm: 0.02,
        lineHeight: 1.15,
        fontSizePx: 22,
        textColorHex: '#18181B',
        backgroundColorHex: '#EAEAEA',
        alignment: 'center',
        quadCorners: [
          { xPct: 25, yPct: 30 },
          { xPct: 75, yPct: 30 },
          { xPct: 75, yPct: 55 },
          { xPct: 25, yPct: 55 },
        ],
      },
    },
  ]);

  const { data: outRaw } = await sharp(rendered.outputBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const mask = rendered.expandedMaskBoxes[0];
  let outsideChanged = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inMask =
        x >= mask.left &&
        x < mask.left + mask.width &&
        y >= mask.top &&
        y < mask.top + mask.height;
      if (inMask) continue;

      const idx = (y * width + x) * 4;
      if (
        outRaw[idx] !== raw[idx] ||
        outRaw[idx + 1] !== raw[idx + 1] ||
        outRaw[idx + 2] !== raw[idx + 2]
      ) {
        outsideChanged++;
      }
    }
  }

  assert.equal(outsideChanged, 0);
});

async function renderSyntheticCrop(
  text: string,
  family: string,
  weight: number,
  italic: boolean,
  fgHex: string,
  bgHex: string
): Promise<string> {
  const variant = resolveCanvasFontVariant(family, weight, italic);
  const canvas = createCanvas(520, 120);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 520, 120);
  ctx.fillStyle = fgHex;
  ctx.font = `54px "${variant.alias}"`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 260, 60);
  return canvas.toBuffer('image/png').toString('base64');
}

test('analyzeSelectionOpenSource detects Thin vs Semi-Bold vs Black weights, italic/bold-italic, and exact image ink color', async () => {
  const thinCrop = await renderSyntheticCrop(
    'AUTUMN MENU',
    'Montserrat',
    100,
    false,
    '#1B1C19',
    '#F7F7F4'
  );
  const thinRes = await analyzeSelectionOpenSource(
    thinCrop,
    { id: 'thin', leftPct: 10, topPct: 10, widthPct: 80, heightPct: 20, originalText: '', replacementText: '' },
    520,
    120
  );
  assert.ok(thinRes.weight <= 200, `Expected Thin/Extra-Light weight <= 200, got ${thinRes.weight}`);
  assert.equal(thinRes.italic, false);
  assert.equal(thinRes.textColorHex, '#1B1C19');
  assert.equal(thinRes.backgroundColorHex, '#F7F7F4');

  const semiBoldRedCrop = await renderSyntheticCrop(
    'SPECIAL OFFER',
    'Montserrat',
    600,
    false,
    '#C83228',
    '#F7F7F4'
  );
  const semiRes = await analyzeSelectionOpenSource(
    semiBoldRedCrop,
    { id: 'semi', leftPct: 10, topPct: 10, widthPct: 80, heightPct: 20, originalText: '', replacementText: '' },
    520,
    120
  );
  assert.ok(semiRes.weight >= 500 && semiRes.weight <= 700, `Expected Semi-Bold ~600, got ${semiRes.weight}`);
  assert.equal(semiRes.italic, false);
  assert.equal(semiRes.textColorHex, '#C83228');

  const boldItalicDarkCrop = await renderSyntheticCrop(
    'WINTER SALE',
    'Playfair Display',
    700,
    true,
    '#E6C15C',
    '#16202A'
  );
  const darkRes = await analyzeSelectionOpenSource(
    boldItalicDarkCrop,
    { id: 'dark', leftPct: 10, topPct: 10, widthPct: 80, heightPct: 20, originalText: '', replacementText: '' },
    520,
    120
  );
  assert.equal(darkRes.classification, 'serif');
  assert.equal(darkRes.italic, true);
  assert.ok(darkRes.weight >= 600, `Expected Bold weight >= 600, got ${darkRes.weight}`);
  assert.equal(darkRes.textColorHex, '#E6C15C');
  assert.equal(darkRes.backgroundColorHex, '#16202A');

  const blackCrop = await renderSyntheticCrop(
    'GRAND OPENING',
    'Montserrat',
    900,
    false,
    '#111111',
    '#F7F7F4'
  );
  const blackRes = await analyzeSelectionOpenSource(
    blackCrop,
    { id: 'black', leftPct: 10, topPct: 10, widthPct: 80, heightPct: 20, originalText: '', replacementText: '' },
    520,
    120
  );
  assert.ok(blackRes.weight >= 800, `Expected Black/Extra-Bold >= 800, got ${blackRes.weight}`);
  assert.equal(blackRes.textColorHex, '#111111');
});

test('renderSelectionsIntoImage preserves weight differences (100 Thin vs 900 Black) in final canvas output', async () => {
  const basePng = await sharp({
    create: { width: 320, height: 120, channels: 4, background: { r: 247, g: 247, b: 244, alpha: 1 } },
  })
    .png()
    .toBuffer();

  const renderWithWeight = async (weight: number) => {
    const out = await renderSelectionsIntoImage(basePng, [
      {
        selectionId: 'w-test',
        boxPct: { leftPct: 10, topPct: 15, widthPct: 80, heightPct: 70 },
        replacementText: 'MENU',
        style: {
          fontFamily: 'Montserrat',
          classification: 'sans',
          weight,
          italic: false,
          allCaps: true,
          letterSpacingEm: 0,
          lineHeight: 1.15,
          fontSizePx: 44,
          textColorHex: '#1B1C19',
          backgroundColorHex: '#F7F7F4',
          alignment: 'center',
          quadCorners: [
            { xPct: 10, yPct: 15 },
            { xPct: 90, yPct: 15 },
            { xPct: 90, yPct: 85 },
            { xPct: 10, yPct: 85 },
          ],
        },
      },
    ]);
    const { data } = await sharp(out.outputBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let darkPixels = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 150) darkPixels++;
    }
    return darkPixels;
  };

  const thinInkCount = await renderWithWeight(100);
  const blackInkCount = await renderWithWeight(900);
  assert.ok(
    blackInkCount > thinInkCount * 2.5,
    `Expected 900 Black ink area (${blackInkCount}) >> 100 Thin ink area (${thinInkCount})`
  );
});

test('multilingual script detection, CJK space-less wrapping, and Arabic/Japanese/Cyrillic canvas rendering', async () => {
  assert.equal(detectTextScript('خصم الشتاء'), 'arabic');
  assert.equal(detectTextScript('冬のセール'), 'japanese');
  assert.equal(detectTextScript('겨울 세일'), 'korean');
  assert.equal(detectTextScript('Зимняя скидка'), 'cyrillic');
  assert.equal(detectTextScript('Giảm giá đặc biệt'), 'vietnamese');

  assert.equal(inferTesseractLangFromText('خصم خاص'), 'ara+eng');
  assert.equal(inferTesseractLangFromText('冬の特別セール'), 'jpn+eng');
  assert.equal(inferTesseractLangFromText('PROMO AKHIR TAHUN', 'ind'), 'ind+eng');

  // Japanese text without spaces should wrap into multiple lines within box width
  const wrappedJp = wrapTextGreedy(
    '冬の特別セール開催中全品半額',
    160,
    24,
    'sans',
    600,
    0,
    false
  );
  assert.ok(wrappedJp.length >= 2, `Expected space-less Japanese text to wrap across lines, got: ${wrappedJp.join(' / ')}`);

  // Render Arabic RTL & Japanese text onto an image cleanly and verify pixels are painted
  const basePng = await sharp({
    create: { width: 420, height: 140, channels: 4, background: { r: 247, g: 247, b: 244, alpha: 1 } },
  })
    .png()
    .toBuffer();

  for (const [label, sample] of [
    ['Arabic RTL', 'خصم خاص'],
    ['Japanese', '冬のセール'],
    ['Cyrillic', 'ЗИМНЯЯ СКИДКА'],
  ] as const) {
    const out = await renderSelectionsIntoImage(basePng, [
      {
        selectionId: `lang-${label}`,
        boxPct: { leftPct: 10, topPct: 15, widthPct: 80, heightPct: 70 },
        replacementText: sample,
        style: {
          fontFamily: 'DM Sans',
          classification: 'sans',
          weight: 700,
          italic: false,
          allCaps: false,
          letterSpacingEm: 0.03,
          lineHeight: 1.18,
          fontSizePx: 38,
          textColorHex: '#1B1C19',
          backgroundColorHex: '#F7F7F4',
          alignment: 'center',
          quadCorners: [
            { xPct: 10, yPct: 15 },
            { xPct: 90, yPct: 15 },
            { xPct: 90, yPct: 85 },
            { xPct: 10, yPct: 85 },
          ],
        },
      },
    ]);
    const { data } = await sharp(out.outputBuffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let inkPx = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 160) inkPx++;
    }
    assert.ok(inkPx > 120, `Expected crisp ink pixels rendered for ${label}, got ${inkPx}`);
  }
});


