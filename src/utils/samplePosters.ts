import {
  ALLOWED_MIME_TYPES,
  DEMO_PRESETS,
  MAX_FILE_BYTES_FREE,
  MAX_FILE_BYTES_PAID,
} from '../data/landingContent';
import type { SamplePresetId, UploadTier } from '../types/textswap';

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  maxBytes: number;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateUploadFile(file: File, tier: UploadTier): FileValidationResult {
  const maxBytes = tier === 'free' ? MAX_FILE_BYTES_FREE : MAX_FILE_BYTES_PAID;
  const maxMb = tier === 'free' ? 3 : 10;

  if (!ALLOWED_MIME_TYPES.includes(file.type as (typeof ALLOWED_MIME_TYPES)[number])) {
    return {
      valid: false,
      maxBytes,
      error: 'Unsupported format. Please upload a PNG, JPG, or WebP image.',
    };
  }

  if (file.size > maxBytes) {
    return {
      valid: false,
      maxBytes,
      error: `File is ${formatFileSize(file.size)}, which exceeds the ${maxMb} MB ${tier === 'free' ? 'free' : 'paid'} limit.`,
    };
  }

  return { valid: true, maxBytes };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

function drawCafeMenuOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  variant: 'before' | 'after'
) {
  ctx.save();
  // Ivory cotton card occupies roughly x: 23%..71%, y: 31%..81%
  // Cup overlaps top right around x: 52%..71%, y: 31%..38%, so keep text centered at x=46%, y=43%..74%
  const centerX = width * 0.465;
  ctx.translate(centerX, height * 0.56);
  ctx.rotate((-0.65 * Math.PI) / 180);
  ctx.globalCompositeOperation = 'multiply';

  const inkDark = 'rgba(32, 26, 22, 0.88)';
  const inkMuted = 'rgba(68, 56, 48, 0.82)';

  ctx.textAlign = 'center';
  ctx.fillStyle = inkMuted;
  ctx.font = `500 ${Math.round(width * 0.017)}px "DM Sans", sans-serif`;
  ctx.fillText(variant === 'before' ? 'SEASONAL ROASTERY' : 'WINTER ARCHIVE', 0, -height * 0.145);

  ctx.fillStyle = inkDark;
  ctx.font = `700 ${Math.round(width * 0.052)}px "Playfair Display", Georgia, serif`;
  ctx.fillText(variant === 'before' ? 'AUTUMN' : 'WINTER', 0, -height * 0.088);
  ctx.fillText(variant === 'before' ? 'HARVEST' : 'SOLSTICE', 0, -height * 0.036);

  // Hairline rule
  ctx.strokeStyle = 'rgba(55, 45, 38, 0.4)';
  ctx.lineWidth = Math.max(1, width * 0.0015);
  ctx.beginPath();
  ctx.moveTo(-width * 0.11, -height * 0.008);
  ctx.lineTo(width * 0.11, -height * 0.008);
  ctx.stroke();

  const items =
    variant === 'before'
      ? [
          ['Single Origin Pour Over', '$5.50'],
          ['Brown Butter Cortado', '$5.75'],
          ['Cardamom Oat Latte', '$6.25'],
          ['Maple Brioche Toast', '$7.00'],
        ]
      : [
          ['Reserve Geisha Pour Over', '$6.00'],
          ['Spiced Velvet Cortado', '$6.00'],
          ['Roasted Chestnut Latte', '$6.50'],
          ['Warm Almond Galette', '$7.50'],
        ];

  ctx.font = `400 ${Math.round(width * 0.02)}px "DM Sans", sans-serif`;
  items.forEach(([label, price], idx) => {
    const y = height * 0.035 + idx * (height * 0.038);
    ctx.textAlign = 'left';
    ctx.fillStyle = inkDark;
    ctx.fillText(label, -width * 0.165, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = inkMuted;
    ctx.fillText(price, width * 0.165, y);
  });

  ctx.font = `italic 600 ${Math.round(width * 0.017)}px "Playfair Display", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = inkMuted;
  ctx.fillText(
    variant === 'before' ? 'Served daily 7am – 3pm' : 'Limited December menu',
    0,
    height * 0.205
  );

  ctx.restore();
}

function drawEventPosterOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  variant: 'before' | 'after'
) {
  ctx.save();
  // Poster sheet sits cleanly at x: 24%..76%, y: 23.5%..76.5%
  const centerX = width * 0.5;
  ctx.globalCompositeOperation = 'multiply';
  const inkBlack = 'rgba(24, 24, 27, 0.9)';
  const inkAccent = 'rgba(29, 78, 216, 0.88)';
  const inkMuted = 'rgba(63, 63, 70, 0.82)';

  ctx.textAlign = 'center';
  ctx.fillStyle = inkMuted;
  ctx.font = `500 ${Math.round(width * 0.018)}px "DM Sans", sans-serif`;
  ctx.fillText(
    variant === 'before' ? 'CONTEMPORARY PRINT EXHIBITION' : 'ANNUAL DESIGN SYMPOSIUM',
    centerX,
    height * 0.305
  );

  ctx.fillStyle = inkBlack;
  ctx.font = `700 ${Math.round(width * 0.095)}px "Oswald", sans-serif`;
  ctx.fillText(variant === 'before' ? 'OPENING' : 'CLOSING', centerX, height * 0.43);
  ctx.fillText(variant === 'before' ? 'NIGHT' : 'WEEKEND', centerX, height * 0.53);

  // Geometric accent bar
  ctx.fillStyle = inkAccent;
  ctx.fillRect(width * 0.34, height * 0.565, width * 0.32, Math.max(3, height * 0.005));

  ctx.fillStyle = inkBlack;
  ctx.font = `600 ${Math.round(width * 0.025)}px "DM Sans", sans-serif`;
  ctx.fillText(
    variant === 'before' ? 'NOV 14 · GALLERY FOUR' : 'DEC 20 · STUDIO WEST',
    centerX,
    height * 0.625
  );

  ctx.fillStyle = inkMuted;
  ctx.font = `400 ${Math.round(width * 0.018)}px "DM Sans", sans-serif`;
  ctx.fillText(
    variant === 'before'
      ? 'Doors 18:30 · 42 Mercer Street'
      : 'Doors 19:00 · 18 Crosby Loft',
    centerX,
    height * 0.67
  );

  ctx.fillText(
    variant === 'before' ? 'RSVP AT STUDIO.ARCHIVE' : 'PASSES AT STUDIO.ARCHIVE',
    centerX,
    height * 0.725
  );

  ctx.restore();
}

function drawRetailCardOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  variant: 'before' | 'after'
) {
  // Card quad in scene_retail_flyer:
  // TL(0.144, 0.351), TR(0.498, 0.389), BR(0.479, 0.721), BL(0.125, 0.672)
  // Render crisp typography onto an offscreen flat card canvas, then map in vertical slices
  const cardW = 720;
  const cardH = 480;
  const off = document.createElement('canvas');
  off.width = cardW;
  off.height = cardH;
  const octx = off.getContext('2d');
  if (!octx) return;

  octx.textAlign = 'left';
  octx.fillStyle = 'rgba(55, 65, 81, 0.8)';
  octx.font = '500 22px "DM Sans", sans-serif';
  octx.fillText(variant === 'before' ? 'NO. 04 · COLD PRESSED' : 'NO. 07 · LIMITED BATCH', 56, 86);

  octx.fillStyle = 'rgba(17, 24, 39, 0.92)';
  octx.font = '700 66px "Plus Jakarta Sans", sans-serif';
  octx.fillText(variant === 'before' ? 'BOTANICAL' : 'RADIANCE', 56, 178);
  octx.fillText(variant === 'before' ? 'SERUM 04' : 'ELIXIR 07', 56, 252);

  octx.fillStyle = 'rgba(180, 83, 9, 0.9)';
  octx.fillRect(56, 286, 120, 4);

  octx.fillStyle = 'rgba(31, 41, 55, 0.88)';
  octx.font = '600 26px "DM Sans", sans-serif';
  octx.fillText(
    variant === 'before' ? '20% OFF STUDIO LAUNCH' : 'WINTER ARCHIVE EDITION',
    56,
    348
  );

  octx.fillStyle = 'rgba(75, 85, 99, 0.78)';
  octx.font = '400 21px "DM Sans", sans-serif';
  octx.fillText(
    variant === 'before' ? '30 ml · Pure Neroli & Squalane' : '50 ml · Rosehip & Bakuchiol',
    56,
    392
  );

  const tl = { x: width * 0.144, y: height * 0.351 };
  const tr = { x: width * 0.498, y: height * 0.389 };
  const br = { x: width * 0.479, y: height * 0.721 };
  const bl = { x: width * 0.125, y: height * 0.672 };

  ctx.save();
  ctx.globalCompositeOperation = 'multiply';

  // Bilinear strip projection across 40 columns so perspective tilt & scale match the angled card
  const strips = 40;
  for (let i = 0; i < strips; i++) {
    const u0 = i / strips;
    const u1 = (i + 1) / strips;
    const sx = u0 * cardW;
    const sw = cardW / strips;

    const topX0 = tl.x + (tr.x - tl.x) * u0;
    const topY0 = tl.y + (tr.y - tl.y) * u0;
    const topX1 = tl.x + (tr.x - tl.x) * u1;
    const topY1 = tl.y + (tr.y - tl.y) * u1;

    const botX0 = bl.x + (br.x - bl.x) * u0;
    const botY0 = bl.y + (br.y - bl.y) * u0;

    const dx = topX1 - topX0;
    const dy = topY1 - topY0;
    const vx = botX0 - topX0;
    const vy = botY0 - topY0;

    ctx.save();
    ctx.setTransform(
      dx / sw,
      dy / sw,
      vx / cardH,
      vy / cardH,
      topX0,
      topY0
    );
    ctx.drawImage(off, sx, 0, sw, cardH, 0, 0, sw + 0.6, cardH);
    ctx.restore();
  }

  ctx.restore();
}

export async function renderPosterPair(presetId: SamplePresetId): Promise<{
  beforeUrl: string;
  afterUrl: string;
  width: number;
  height: number;
}> {
  const preset = DEMO_PRESETS.find((item) => item.id === presetId) ?? DEMO_PRESETS[0];
  await document.fonts.ready;
  const baseImg = await loadImage(preset.baseImageUrl);

  const width = baseImg.naturalWidth;
  const height = baseImg.naturalHeight;

  const renderVariant = (variant: 'before' | 'after'): string => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return preset.baseImageUrl;

    ctx.drawImage(baseImg, 0, 0, width, height);

    if (preset.id === 'cafe-menu') {
      drawCafeMenuOverlay(ctx, width, height, variant);
    } else if (preset.id === 'event-poster') {
      drawEventPosterOverlay(ctx, width, height, variant);
    } else {
      drawRetailCardOverlay(ctx, width, height, variant);
    }

    return canvas.toDataURL('image/jpeg', 0.92);
  };

  return {
    beforeUrl: renderVariant('before'),
    afterUrl: renderVariant('after'),
    width,
    height,
  };
}

export async function buildSampleUploadFile(presetId: SamplePresetId = 'cafe-menu'): Promise<File> {
  const preset = DEMO_PRESETS.find((item) => item.id === presetId) ?? DEMO_PRESETS[0];
  await document.fonts.ready;
  const baseImg = await loadImage(preset.baseImageUrl);

  const canvas = document.createElement('canvas');
  canvas.width = baseImg.naturalWidth;
  canvas.height = baseImg.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  ctx.drawImage(baseImg, 0, 0);
  if (preset.id === 'cafe-menu') {
    drawCafeMenuOverlay(ctx, canvas.width, canvas.height, 'before');
  } else if (preset.id === 'event-poster') {
    drawEventPosterOverlay(ctx, canvas.width, canvas.height, 'before');
  } else {
    drawRetailCardOverlay(ctx, canvas.width, canvas.height, 'before');
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('Failed to encode sample image'));
      },
      'image/jpeg',
      0.92
    );
  });

  return new File([blob], preset.sampleFileName, { type: 'image/jpeg' });
}
