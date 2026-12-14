import assert from 'node:assert/strict';
import test from 'node:test';
import { formatFileSize, validateUploadFile } from './samplePosters.ts';

function makeFakeFile(name: string, type: string, sizeBytes: number): File {
  const blob = new Blob([new Uint8Array(sizeBytes)], { type });
  return new File([blob], name, { type });
}

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2 KB');
  assert.equal(formatFileSize(3 * 1024 * 1024), '3.00 MB');
});

test('validateUploadFile allows PNG/JPG/WebP under 3 MB for free tier', () => {
  const png = makeFakeFile('menu.png', 'image/png', 1024 * 1024);
  const jpg = makeFakeFile('poster.jpg', 'image/jpeg', 2.9 * 1024 * 1024);
  const webp = makeFakeFile('flyer.webp', 'image/webp', 500 * 1024);

  assert.equal(validateUploadFile(png, 'free').valid, true);
  assert.equal(validateUploadFile(jpg, 'free').valid, true);
  assert.equal(validateUploadFile(webp, 'free').valid, true);
});

test('validateUploadFile rejects >3 MB on free tier but allows <=10 MB on paid tier', () => {
  const fourMb = makeFakeFile('poster-hq.png', 'image/png', 4 * 1024 * 1024);

  const freeRes = validateUploadFile(fourMb, 'free');
  assert.equal(freeRes.valid, false);
  assert.match(freeRes.error ?? '', /3 MB/);

  const paidRes = validateUploadFile(fourMb, 'paid');
  assert.equal(paidRes.valid, true);
});

test('validateUploadFile rejects >10 MB on paid tier and rejects unsupported types', () => {
  const elevenMb = makeFakeFile('huge.jpg', 'image/jpeg', 11 * 1024 * 1024);
  const pdf = makeFakeFile('doc.pdf', 'application/pdf', 200 * 1024);

  assert.equal(validateUploadFile(elevenMb, 'paid').valid, false);
  assert.equal(validateUploadFile(pdf, 'paid').valid, false);
});
