export interface Point2D {
  x: number;
  y: number;
}

export type QuadPoints = [Point2D, Point2D, Point2D, Point2D];

/**
 * Solves an 8x8 linear system Ax = b via Gaussian elimination with partial pivoting.
 */
function solveLinearSystem8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, idx) => [...row, b[idx]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }

    if (maxVal < 1e-10) {
      throw new Error('Degenerate quad corners: cannot solve homography.');
    }

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      if (Math.abs(factor) < 1e-12) continue;
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes 3x3 row-major projective homography H mapping src -> dst.
 */
export function computeHomography(src: QuadPoints, dst: QuadPoints): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const sx = src[i].x;
    const sy = src[i].y;
    const dx = dst[i].x;
    const dy = dst[i].y;

    A.push([sx, sy, 1, 0, 0, 0, -dx * sx, -dx * sy]);
    b.push(dx);

    A.push([0, 0, 0, sx, sy, 1, -dy * sx, -dy * sy]);
    b.push(dy);
  }

  const h = solveLinearSystem8(A, b);
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export function applyHomography(H: number[], p: Point2D): Point2D {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  if (Math.abs(w) < 1e-10) {
    return { x: p.x, y: p.y };
  }
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / w,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / w,
  };
}

export function invertHomography(H: number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const Hc = -(a * f - c * d);
  const I = a * e - b * d;

  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-10) {
    throw new Error('Singular homography matrix cannot be inverted.');
  }
  const invDet = 1 / det;
  return [
    A * invDet,
    D * invDet,
    G * invDet,
    B * invDet,
    E * invDet,
    Hc * invDet,
    C * invDet,
    F * invDet,
    I * invDet,
  ];
}

/**
 * Warps a source RGBA patch (srcW x srcH) into a destination RGBA canvas (dstW x dstH)
 * using backward projective mapping with bilinear sampling.
 */
export function warpRgbaPatchToQuad(
  srcRgba: Uint8Array | Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  dstQuad: QuadPoints
): Uint8Array {
  const dstRgba = new Uint8Array(dstW * dstH * 4);
  const srcQuad: QuadPoints = [
    { x: 0, y: 0 },
    { x: srcW - 1, y: 0 },
    { x: srcW - 1, y: srcH - 1 },
    { x: 0, y: srcH - 1 },
  ];

  // Map dst -> src directly via computeHomography(dstQuad, srcQuad)
  const Hinv = computeHomography(dstQuad, srcQuad);

  const minX = Math.max(0, Math.floor(Math.min(...dstQuad.map((p) => p.x))) - 1);
  const maxX = Math.min(dstW - 1, Math.ceil(Math.max(...dstQuad.map((p) => p.x))) + 1);
  const minY = Math.max(0, Math.floor(Math.min(...dstQuad.map((p) => p.y))) - 1);
  const maxY = Math.min(dstH - 1, Math.ceil(Math.max(...dstQuad.map((p) => p.y))) + 1);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const srcPt = applyHomography(Hinv, { x, y });
      if (srcPt.x < 0 || srcPt.y < 0 || srcPt.x >= srcW - 1 || srcPt.y >= srcH - 1) {
        continue;
      }

      const x0 = Math.floor(srcPt.x);
      const y0 = Math.floor(srcPt.y);
      const x1 = x0 + 1;
      const y1 = y0 + 1;
      const fx = srcPt.x - x0;
      const fy = srcPt.y - y0;

      const idx00 = (y0 * srcW + x0) * 4;
      const idx10 = (y0 * srcW + x1) * 4;
      const idx01 = (y1 * srcW + x0) * 4;
      const idx11 = (y1 * srcW + x1) * 4;

      const dstIdx = (y * dstW + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top = srcRgba[idx00 + c] * (1 - fx) + srcRgba[idx10 + c] * fx;
        const bot = srcRgba[idx01 + c] * (1 - fx) + srcRgba[idx11 + c] * fx;
        dstRgba[dstIdx + c] = Math.round(top * (1 - fy) + bot * fy);
      }
    }
  }

  return dstRgba;
}
