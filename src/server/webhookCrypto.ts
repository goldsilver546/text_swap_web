import crypto from 'crypto';

export function signWebhookPayload(rawPayload: string, secret: string): string {
  const digest = crypto
    .createHmac('sha256', secret)
    .update(rawPayload)
    .digest('hex');
  return `sha256=${digest}`;
}

export function verifyWebhookSignature(
  rawPayload: string,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const cleanHeader = signatureHeader.trim();
  const providedHex = cleanHeader.startsWith('sha256=')
    ? cleanHeader.slice(7)
    : cleanHeader;
  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawPayload)
    .digest('hex');

  const a = Buffer.from(providedHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
