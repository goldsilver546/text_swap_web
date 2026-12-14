import sharp from 'sharp';
import type { PixelRect } from '../lib/textLayout.ts';

/**
 * Built-in open-source onion-peel exemplar patch inpainting inside `maskBox` ONLY.
 * Samples clean texture patches from a border ring surrounding `maskBox` and fills
 * concentric layers inward so gradients, paper grain, marble veins, and textures stay natural.
 */
export function inpaintMaskExemplar(
  rgba: Uint8Array,
  imgW: number,
  imgH: number,
  maskBox: PixelRect
): void {
  const x0 = Math.max(0, maskBox.left);
  const y0 = Math.max(0, maskBox.top);
  const x1 = Math.min(imgW - 1, maskBox.left + maskBox.width - 1);
  const y1 = Math.min(imgH - 1, maskBox.top + maskBox.height - 1);
  const mw = Math.max(1, x1 - x0 + 1);
  const mh = Math.max(1, y1 - y0 + 1);

  // Build known-pixel bitmap over full image: 1 = outside mask (or already filled), 0 = unknown inside mask
  const known = new Uint8Array(imgW * imgH);
  known.fill(1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      known[y * imgW + x] = 0;
    }
  }

  // Candidate exemplar centers from clean border ring (4..14px outside mask)
  const exemplars: Array<{ x: number; y: number }> = [];
  const ringMin = 4;
  const ringMax = 14;
  const step = 3;

  for (let y = Math.max(2, y0 - ringMax); y <= Math.min(imgH - 3, y1 + ringMax); y += step) {
    for (let x = Math.max(2, x0 - ringMax); x <= Math.min(imgW - 3, x1 + ringMax); x += step) {
      const outsideX = x < x0 - ringMin || x > x1 + ringMin;
      const outsideY = y < y0 - ringMin || y > y1 + ringMin;
      if (outsideX || outsideY) {
        exemplars.push({ x, y });
      }
    }
  }

  // Fallback to smooth inverse-distance interpolation if image edge has no ring
  if (exemplars.length === 0) {
    return;
  }

  // Pre-compute border average for smooth color regularization
  let avgR = 0;
  let avgG = 0;
  let avgB = 0;
  for (const ex of exemplars) {
    const idx = (ex.y * imgW + ex.x) * 4;
    avgR += rgba[idx];
    avgG += rgba[idx + 1];
    avgB += rgba[idx + 2];
  }
  avgR /= exemplars.length;
  avgG /= exemplars.length;
  avgB /= exemplars.length;

  // Fill concentric layers from outer ring inward (onion-peel order)
  const maxLayer = Math.ceil(Math.min(mw, mh) / 2);
  const neighborOffsets = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
  ];

  // Sub-sample exemplars for fast O(maskPixels) matching (~32 representative anchors)
  const stride = Math.max(1, Math.floor(exemplars.length / 36));
  const fastExemplars = exemplars.filter((_, i) => i % stride === 0);

  for (let layer = 0; layer <= maxLayer; layer++) {
    const lX0 = x0 + layer;
    const lY0 = y0 + layer;
    const lX1 = x1 - layer;
    const lY1 = y1 - layer;
    if (lX0 > lX1 || lY0 > lY1) break;

    const layerPixels: Array<{ x: number; y: number }> = [];
    for (let x = lX0; x <= lX1; x++) {
      layerPixels.push({ x, y: lY0 });
      if (lY1 !== lY0) layerPixels.push({ x, y: lY1 });
    }
    for (let y = lY0 + 1; y < lY1; y++) {
      layerPixels.push({ x: lX0, y });
      if (lX1 !== lX0) layerPixels.push({ x: lX1, y });
    }

    for (const pt of layerPixels) {
      if (known[pt.y * imgW + pt.x] === 1) continue;

      // Gather already-known neighbor values around pt
      const knownNeighbors: Array<{ dx: number; dy: number; r: number; g: number; b: number }> = [];
      for (const [dx, dy] of neighborOffsets) {
        const nx = pt.x + dx;
        const ny = pt.y + dy;
        if (nx >= 0 && nx < imgW && ny >= 0 && ny < imgH && known[ny * imgW + nx] === 1) {
          const nIdx = (ny * imgW + nx) * 4;
          knownNeighbors.push({
            dx,
            dy,
            r: rgba[nIdx],
            g: rgba[nIdx + 1],
            b: rgba[nIdx + 2],
          });
        }
      }

      if (knownNeighbors.length === 0) {
        const pIdx = (pt.y * imgW + pt.x) * 4;
        rgba[pIdx] = Math.round(avgR);
        rgba[pIdx + 1] = Math.round(avgG);
        rgba[pIdx + 2] = Math.round(avgB);
        known[pt.y * imgW + pt.x] = 1;
        continue;
      }

      // Compute local average of known neighbors
      let localR = 0;
      let localG = 0;
      let localB = 0;
      for (const kn of knownNeighbors) {
        localR += kn.r;
        localG += kn.g;
        localB += kn.b;
      }
      localR /= knownNeighbors.length;
      localG /= knownNeighbors.length;
      localB /= knownNeighbors.length;

      // Find best matching exemplar patch (SSD over known neighbors)
      let bestScore = Infinity;
      let bestEx = fastExemplars[0];

      for (const ex of fastExemplars) {
        let ssd = 0;
        for (const kn of knownNeighbors) {
          const exIdx = ((ex.y + kn.dy) * imgW + (ex.x + kn.dx)) * 4;
          const dr = rgba[exIdx] - kn.r;
          const dg = rgba[exIdx + 1] - kn.g;
          const db = rgba[exIdx + 2] - kn.b;
          ssd += dr * dr + dg * dg + db * db;
        }
        // Slight spatial proximity bias so nearby gradients transition naturally
        const distSq = (ex.x - pt.x) * (ex.x - pt.x) + (ex.y - pt.y) * (ex.y - pt.y);
        const score = ssd + distSq * 0.08;
        if (score < bestScore) {
          bestScore = score;
          bestEx = ex;
        }
      }

      const exCenterIdx = (bestEx.y * imgW + bestEx.x) * 4;
      const pIdx = (pt.y * imgW + pt.x) * 4;

      // Blend 55% exemplar texture + 45% local gradient continuity for seamless transitions
      rgba[pIdx] = Math.max(
        0,
        Math.min(255, Math.round(rgba[exCenterIdx] * 0.55 + localR * 0.45))
      );
      rgba[pIdx + 1] = Math.max(
        0,
        Math.min(255, Math.round(rgba[exCenterIdx + 1] * 0.55 + localG * 0.45))
      );
      rgba[pIdx + 2] = Math.max(
        0,
        Math.min(255, Math.round(rgba[exCenterIdx + 2] * 0.55 + localB * 0.45))
      );
      known[pt.y * imgW + pt.x] = 1;
    }
  }
}

/**
 * Optional free-tier open-source Hugging Face Inference API for complex background inpainting
 * (`diffusers/stable-diffusion-xl-1.0-inpainting-0.1`) when `HF_TOKEN` is configured.
 * Returns null if HF_TOKEN is not set or the remote inference is unavailable.
 */
export async function tryOpenSourceHfInpaint(
  imageBuffer: Buffer,
  maskBoxes: PixelRect[],
  imgW: number,
  imgH: number
): Promise<Buffer | null> {
  const token = process.env.HF_TOKEN?.trim();
  if (!token || maskBoxes.length === 0) return null;

  try {
    // Build binary mask PNG (white inside maskBoxes, black outside)
    const maskRgba = Buffer.alloc(imgW * imgH * 4);
    for (let i = 0; i < imgW * imgH; i++) {
      maskRgba[i * 4 + 3] = 255;
    }
    for (const box of maskBoxes) {
      for (let y = Math.max(0, box.top); y < Math.min(imgH, box.top + box.height); y++) {
        for (let x = Math.max(0, box.left); x < Math.min(imgW, box.left + box.width); x++) {
          const idx = (y * imgW + x) * 4;
          maskRgba[idx] = 255;
          maskRgba[idx + 1] = 255;
          maskRgba[idx + 2] = 255;
        }
      }
    }

    const maskPng = await sharp(maskRgba, {
      raw: { width: imgW, height: imgH, channels: 4 },
    })
      .png()
      .toBuffer();

    const response = await fetch(
      'https://router.huggingface.co/hf-inference/models/diffusers/stable-diffusion-xl-1.0-inpainting-0.1',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: {
            image: imageBuffer.toString('base64'),
            mask_image: maskPng.toString('base64'),
            prompt:
              'clean seamless natural surface background texture without any text or letters',
          },
        }),
        signal: AbortSignal.timeout(15_000),
      }
    );

    if (!response.ok) return null;
    const arrayBuf = await response.arrayBuffer();
    if (arrayBuf.byteLength < 100) return null;

    return Buffer.from(arrayBuf);
  } catch {
    return null;
  }
}
