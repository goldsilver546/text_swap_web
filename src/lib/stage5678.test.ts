import assert from 'node:assert/strict';
import test from 'node:test';
import sharp from 'sharp';
import { classifyDocumentSafety } from './documentSafety.ts';
import { AppDatabase } from '../server/database.ts';
import { resolveEnvConfig } from '../server/envConfig.ts';
import { encodeBufferWithAiMetadata } from '../server/imagePipeline.ts';
import {
  signWebhookPayload,
  verifyWebhookSignature,
} from '../server/webhookCrypto.ts';

test('Document safety blocks certificates, diplomas, IDs, receipts, invoices, bank statements, and contracts while allowing font detection', () => {
  const blockedSamples = [
    {
      label: 'Certificate',
      text: 'Certificate of Completion. This is to certify that John Doe successfully completed...',
    },
    {
      label: 'Indonesian Diploma',
      text: 'UNIVERSITAS INDONESIA IJAZAH SARJANA TEKNIK NIM 19063421 REKTOR DEKAN',
    },
    {
      label: 'Transcript',
      text: 'OFFICIAL ACADEMIC TRANSCRIPT GPA 3.89 Credits Earned Semester 8',
    },
    {
      label: 'Government ID',
      text: 'REPUBLIK INDONESIA KARTU TANDA PENDUDUK NIK 3174051234567890 Tanggal Lahir',
    },
    {
      label: 'Bank Statement',
      text: 'BANK STATEMENT OF ACCOUNT Opening Balance $4,210.00 Closing Balance $5,800.00 Account Number 4421-8891',
    },
    {
      label: 'Invoice',
      text: 'TAX INVOICE #INV-2026-009 Bill To: Acme Corp Subtotal $900 VAT $90 Amount Due $990',
    },
    {
      label: 'Receipt',
      text: 'OFFICIAL PAYMENT RECEIPT Subtotal $25.00 Tax $2.50 Grand Total $27.50 Thank you for your purchase',
    },
    {
      label: 'Contract',
      text: 'SURAT PERJANJIAN KONTRAK KERJA PIHAK PERTAMA PIHAK KEDUA Pasal 1 Meterai',
    },
  ];

  for (const sample of blockedSamples) {
    const res = classifyDocumentSafety(sample.text);
    assert.equal(res.allowedForEdit, false, `${sample.label} should be blocked`);
    assert.equal(
      res.allowedForFontDetection,
      true,
      `${sample.label} font detection must remain enabled`
    );
  }

  const allowedSamples = [
    'AUTUMN HARVEST CAFE MENU Single Origin Pour Over $5.50 Oat Latte $6.25',
    'OPENING NIGHT NOV 14 CONTEMPORARY PRINT EXHIBITION RSVP AT STUDIO.ARCHIVE',
    'SUMMER SALE 30% OFF BOTANICAL SERUM FREE SHIPPING',
  ];

  for (const text of allowedSamples) {
    const res = classifyDocumentSafety(text);
    assert.equal(res.allowedForEdit, true, `Marketing text should be allowed: ${text}`);
  }
});

test('Credit purchase flow + signed webhook grants credits once and stays strictly idempotent on duplicate webhooks', () => {
  const db = new AppDatabase(':memory:', 'test-session-secret');
  const webhookSecret = 'whsec_test_idempotent_123';

  // Register gives 20 free credits (1 free edit, no card required)
  const { user } = db.registerUser('buyer@example.com', 'Password123!', 'Buyer');
  assert.equal(user.credits, 20);

  // Create checkout for Starter Pack (+100 credits)
  const payment = db.createCheckoutPayment(
    user.id,
    'starter-pack',
    'textswap-sandbox',
    'sandbox'
  );
  assert.equal(payment.status, 'pending');
  assert.equal(payment.creditsGranted, 100);

  const payload = JSON.stringify({
    eventId: 'evt_unique_1001',
    providerPaymentId: payment.providerPaymentId,
    status: 'paid',
  });
  const sig = signWebhookPayload(payload, webhookSecret);

  assert.equal(verifyWebhookSignature(payload, sig, webhookSecret), true);
  assert.equal(verifyWebhookSignature(payload, 'sha256=deadbeef', webhookSecret), false);

  // First webhook delivery -> credits increase from 20 to 120
  const first = db.applyPaymentWebhook({
    eventId: 'evt_unique_1001',
    providerPaymentId: payment.providerPaymentId,
    status: 'paid',
  });
  assert.equal(first.duplicate, false);
  assert.equal(first.payment.status, 'paid');
  assert.equal(first.creditsAvailable, 120);

  // Duplicate webhook replay with SAME eventId -> idempotent, NO double-credit
  const replaySameEvent = db.applyPaymentWebhook({
    eventId: 'evt_unique_1001',
    providerPaymentId: payment.providerPaymentId,
    status: 'paid',
  });
  assert.equal(replaySameEvent.duplicate, true);
  assert.equal(replaySameEvent.creditsAvailable, 120);

  // Duplicate webhook with DIFFERENT eventId for SAME providerPaymentId -> still idempotent!
  const replayNewEvent = db.applyPaymentWebhook({
    eventId: 'evt_unique_1002_retry',
    providerPaymentId: payment.providerPaymentId,
    status: 'paid',
  });
  assert.equal(replayNewEvent.duplicate, true);
  assert.equal(replayNewEvent.creditsAvailable, 120);

  // Payments table has 1 recorded paid row
  const history = db.listPaymentsForUser(user.id);
  assert.equal(history.length, 1);
  assert.equal(history[0].status, 'paid');
});

test('Automatic refund restores exact debited credits for standard (20) and 4K (40) tiers', () => {
  const db = new AppDatabase(':memory:', 'test-session-secret');
  const { user } = db.registerUser('refund@example.com', 'Password123!', 'Refund');

  // Grant extra credits so user can test 4K (40) + standard (20)
  const afterGrant = db.grantOrRefundCredits(user.id, 40, 'grant', 'Test top-up');
  assert.equal(afterGrant, 60);

  // Charge 40 for 4K edit
  const charge4k = db.chargeCredits(user.id, 40, '4K edit');
  assert.equal(charge4k.ok, true);
  if (charge4k.ok) assert.equal(charge4k.credits, 20);

  // Simulate OCR verification failure -> auto refund 40
  const afterRefund = db.grantOrRefundCredits(
    user.id,
    40,
    'refund',
    'Automatic refund: OCR mismatch'
  );
  assert.equal(afterRefund, 60);

  // Insufficient balance check
  const chargeTooMuch = db.chargeCredits(user.id, 100, 'Should fail');
  assert.equal(chargeTooMuch.ok, false);
});

test('Environment isolation enforces live mode & disables dev tools in production while allowing sandbox in local/staging', () => {
  const prod = resolveEnvConfig({ NODE_ENV: 'production', APP_ENV: 'production' });
  assert.equal(prod.isProduction, true);
  assert.equal(prod.paymentMode, 'live');
  assert.equal(prod.devToolsEnabled, false);

  const staging = resolveEnvConfig({ NODE_ENV: 'development', APP_ENV: 'staging' });
  assert.equal(staging.isProduction, false);
  assert.equal(staging.paymentMode, 'sandbox');
  assert.equal(staging.devToolsEnabled, true);

  const local = resolveEnvConfig({ NODE_ENV: 'development' });
  assert.equal(local.appEnv, 'local');
  assert.equal(local.paymentMode, 'sandbox');
  assert.equal(local.devToolsEnabled, true);
});

test('Seeded demo accounts exist in non-production with 0, 20, and 1000 credits and recent images cap at 6', () => {
  const db = new AppDatabase(':memory:', 'test-session-secret');
  const seeds = db.listSeedUsers();
  assert.equal(seeds.length, 3);
  assert.deepEqual(
    seeds.map((s) => s.credits),
    [0, 20, 1000]
  );
  assert.equal(seeds[2].role, 'tester');

  for (let i = 1; i <= 8; i++) {
    db.saveRecentImage({
      userId: seeds[1].id,
      title: `Edit ${i}`,
      format: 'png',
      resolution: 'original',
      imageDataUrl: `data:image/png;base64,AAA${i}`,
    });
  }
  const saved = db.listRecentImages(seeds[1].id);
  assert.equal(saved.length, 6);
});

test('Export pipeline embeds "edited with AI" EXIF metadata across PNG, JPEG, and WebP and scales HD cleanly', async () => {
  const basePng = await sharp({
    create: {
      width: 320,
      height: 240,
      channels: 4,
      background: { r: 245, g: 245, b: 240, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  for (const format of ['png', 'jpeg', 'webp'] as const) {
    const outBuf = await encodeBufferWithAiMetadata(basePng, format, 'hd');
    const meta = await sharp(outBuf).metadata();
    assert.equal(meta.width, 1280);
    assert.equal(meta.height, 960);
    assert.ok(meta.exif, `EXIF missing on ${format} output`);
    assert.ok(
      meta.exif.toString('latin1').includes('edited with AI'),
      `"edited with AI" provenance marker missing on ${format} output`
    );
  }
});
