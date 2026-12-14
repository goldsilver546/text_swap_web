import 'dotenv/config';
import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import path from 'path';
import sharp from 'sharp';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  AnalyzeEndpointRequestSchema,
  EditEndpointRequestSchema,
  ExportEndpointRequestSchema,
  OcrEndpointRequestSchema,
  type SelectionAnalysisResult,
} from './src/lib/analysisSchema.ts';
import { classifyDocumentSafety } from './src/lib/documentSafety.ts';
import {
  detectTextScript,
  inferTesseractLangFromText,
  isCjkOrThaiText,
  type OcrLanguageId,
} from './src/lib/languageSupport.ts';
import { EDIT_COST_CREDITS, sharedCreditLedger } from './src/server/creditLedger.ts';
import {
  CREDIT_PACKS,
  sharedDb,
  type UserRecord,
} from './src/server/database.ts';
import { resolveEnvConfig } from './src/server/envConfig.ts';
import {
  analyzeSelectionTypography,
  locateInstructionEdit,
  runCropOcr,
} from './src/server/geminiClient.ts';
import {
  cropRegionToPngBase64,
  encodeBufferWithAiMetadata,
  getImageDimensions,
  renderSelectionsIntoImage,
  RESOLUTION_LONG_EDGE,
  type SelectionRenderStyle,
} from './src/server/imagePipeline.ts';
import { recognizeWithTesseract } from './src/server/openSourceVision.ts';
import {
  signWebhookPayload,
  verifyWebhookSignature,
} from './src/server/webhookCrypto.ts';

const PORT = Number(process.env.PORT ?? 3000);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB upper bound
const STANDARD_EDIT_CREDITS = 20;
const FOUR_K_EDIT_CREDITS = 40;

const envConfig = resolveEnvConfig();

// Sliding-window per-IP rate limiter
const ipRequestLog = new Map<string, number[]>();
function rateLimit(maxPerMinute: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const recent = (ipRequestLog.get(ip) ?? []).filter((ts) => now - ts < 60_000);
    if (recent.length >= maxPerMinute) {
      res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
      return;
    }
    recent.push(now);
    ipRequestLog.set(ip, recent);
    next();
  };
}

function getGuestSessionId(req: Request): string {
  const headerVal = req.header('x-textswap-session');
  if (headerVal && /^[a-zA-Z0-9_-]{4,64}$/.test(headerVal)) {
    return headerVal;
  }
  return 'default-studio-session';
}

function getAuthenticatedUser(req: Request): UserRecord | null {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  return sharedDb.verifySessionToken(token);
}

function sha256Short(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
}

async function validateImageBuffer(imageBuffer: Buffer): Promise<{ width: number; height: number; format: string }> {
  if (imageBuffer.byteLength === 0 || imageBuffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error('Image must be non-empty and under 10 MB.');
  }
  const meta = await sharp(imageBuffer).metadata();
  if (!meta.width || !meta.height || !['png', 'jpeg', 'webp'].includes(meta.format ?? '')) {
    throw new Error('Unsupported or corrupted image file. Only PNG, JPG, and WebP are accepted.');
  }
  return { width: meta.width, height: meta.height, format: meta.format! };
}

function normalizeOcrText(text: string): string {
  return text
    .normalize('NFKC')
    // Strip Arabic vowel harakat marks & zero-width joiners for reliable matching
    .replace(/[\u064B-\u065F\u0670\u200B-\u200F]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function ocrMatchesRequested(observed: string, expected: string): boolean {
  const normObs = normalizeOcrText(observed);
  const normExp = normalizeOcrText(expected);
  if (!normExp) return true;
  if (normObs === normExp) return true;
  if (normObs.includes(normExp)) return true;

  // For CJK / Thai without consistent word spacing, compare compacted character overlap
  const expectedScript = detectTextScript(expected);
  if (isCjkOrThaiText(expected) || expectedScript === 'arabic' || expectedScript === 'devanagari' || expectedScript === 'hebrew') {
    const obsCompact = normObs.replace(/\s+/g, '');
    const expCompact = normExp.replace(/\s+/g, '');
    if (!expCompact) return true;
    if (obsCompact.includes(expCompact)) return true;

    const obsChars = new Map<string, number>();
    for (const ch of Array.from(obsCompact)) {
      obsChars.set(ch, (obsChars.get(ch) ?? 0) + 1);
    }
    let charHits = 0;
    const expArr = Array.from(expCompact);
    for (const ch of expArr) {
      const rem = obsChars.get(ch) ?? 0;
      if (rem > 0) {
        charHits++;
        obsChars.set(ch, rem - 1);
      }
    }
    const minRatio = expectedScript === 'arabic' ? 0.52 : 0.5;
    if (expArr.length > 0 && charHits / expArr.length >= minRatio) {
      return true;
    }
  }

  const expTokens = normExp.split(' ').filter(Boolean);
  const obsTokens = new Set(normObs.split(' ').filter(Boolean));
  const matched = expTokens.filter((tok) => obsTokens.has(tok)).length;
  return expTokens.length > 0 && matched / expTokens.length >= 0.72;
}

const AuthRegisterSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(80).optional().default(''),
});

const AuthLoginSchema = z.object({
  email: z.string().email().max(180),
  password: z.string().min(1).max(128),
});

const ScreenDocSchema = z.object({
  imageBase64: z.string().min(20),
  fileName: z.string().max(180).optional().default(''),
});

const CheckoutSchema = z.object({
  packId: z.string().min(1).max(64),
});

const WebhookBodySchema = z.object({
  eventId: z.string().min(4).max(128),
  providerPaymentId: z.string().min(4).max(128),
  status: z.enum(['paid', 'failed']),
});

const DevGrantCreditsSchema = z.object({
  targetEmail: z.string().email().max(180),
  amount: z.number().int().min(1).max(10000),
  reason: z.string().min(2).max(200).optional().default('Dev tester credit grant'),
});

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // Preserve raw body string on webhook route for strict HMAC verification
  app.use(
    express.json({
      limit: '16mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      appEnv: envConfig.appEnv,
      paymentMode: envConfig.paymentMode,
      devToolsEnabled: envConfig.devToolsEnabled,
    });
  });

  // -------- AUTH & ACCOUNT ENDPOINTS (Stage 6 & 8) --------
  app.get('/api/auth/me', (req, res) => {
    const user = getAuthenticatedUser(req);
    const guestId = getGuestSessionId(req);
    const creditsAvailable = user
      ? user.credits
      : sharedCreditLedger.getAccount(guestId).creditsAvailable;

    res.json({
      user,
      creditsAvailable,
      costPerEdit: STANDARD_EDIT_CREDITS,
      fourKCost: FOUR_K_EDIT_CREDITS,
      envConfig: {
        appEnv: envConfig.appEnv,
        paymentMode: envConfig.paymentMode,
        devToolsEnabled: envConfig.devToolsEnabled,
      },
      seedAccounts: envConfig.devToolsEnabled ? sharedDb.listSeedUsers() : undefined,
      recentImages: user ? sharedDb.listRecentImages(user.id) : [],
    });
  });

  app.post('/api/auth/register', rateLimit(20), (req, res) => {
    const parsed = AuthRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Please enter a valid email and a password of at least 8 characters.',
      });
      return;
    }
    try {
      const { user, token } = sharedDb.registerUser(
        parsed.data.email,
        parsed.data.password,
        parsed.data.name
      );
      res.status(201).json({
        user,
        token,
        creditsAvailable: user.credits,
        message: 'Account created with 20 free credits (1 free edit, no card required).',
      });
    } catch (err) {
      res.status(409).json({
        error: err instanceof Error ? err.message : 'Registration failed.',
      });
    }
  });

  app.post('/api/auth/login', rateLimit(30), (req, res) => {
    const parsed = AuthLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }
    const loggedIn = sharedDb.loginUser(parsed.data.email, parsed.data.password);
    if (!loggedIn) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    res.json({
      user: loggedIn.user,
      token: loggedIn.token,
      creditsAvailable: loggedIn.user.credits,
      recentImages: sharedDb.listRecentImages(loggedIn.user.id),
    });
  });

  // Quick demo seed account switcher — ONLY active when NODE_ENV !== 'production'
  app.post('/api/auth/dev-login', (req, res) => {
    if (!envConfig.devToolsEnabled) {
      res.status(403).json({ error: 'Dev account switcher is disabled in production.' });
      return;
    }
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const seeds = sharedDb.listSeedUsers();
    const target = seeds.find((s) => s.email === email);
    if (!target) {
      res.status(404).json({ error: 'Seeded demo account not found.' });
      return;
    }
    const token = sharedDb.signSessionToken(target);
    res.json({
      user: target,
      token,
      creditsAvailable: target.credits,
      recentImages: sharedDb.listRecentImages(target.id),
    });
  });

  // -------- CREDITS ENDPOINTS --------
  app.get('/api/credits', (req, res) => {
    const user = getAuthenticatedUser(req);
    if (user) {
      res.json({
        creditsAvailable: user.credits,
        costPerEdit: STANDARD_EDIT_CREDITS,
        fourKCost: FOUR_K_EDIT_CREDITS,
      });
      return;
    }
    const sessionId = getGuestSessionId(req);
    res.json({
      ...sharedCreditLedger.getAccount(sessionId),
      fourKCost: FOUR_K_EDIT_CREDITS,
    });
  });

  app.post('/api/credits/reset', (req, res) => {
    if (!envConfig.devToolsEnabled) {
      res.status(403).json({ error: 'Credit reset is disabled in production.' });
      return;
    }
    const sessionId = getGuestSessionId(req);
    const creditsAvailable = sharedCreditLedger.resetCredits(sessionId);
    res.json({ creditsAvailable, costPerEdit: EDIT_COST_CREDITS });
  });

  // -------- RECENT IMAGES ENDPOINTS (Stage 5) --------
  app.get('/api/recent-images', (req, res) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
      res.json({ recentImages: [] });
      return;
    }
    res.json({ recentImages: sharedDb.listRecentImages(user.id) });
  });

  app.delete('/api/recent-images', (req, res) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in required.' });
      return;
    }
    sharedDb.clearRecentImages(user.id);
    res.json({ ok: true, recentImages: [] });
  });

  // -------- PAYMENTS & IDEMPOTENT WEBHOOK ENDPOINTS (Stages 6 & 8) --------
  app.get('/api/payments', (req, res) => {
    const user = getAuthenticatedUser(req);
    res.json({
      packs: CREDIT_PACKS,
      paymentMode: envConfig.paymentMode,
      payments: user ? sharedDb.listPaymentsForUser(user.id) : [],
    });
  });

  app.post('/api/payments/checkout', rateLimit(20), (req, res) => {
    const user = getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in or create an account before buying credits.' });
      return;
    }
    const parsed = CheckoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid credit pack selected.' });
      return;
    }

    try {
      const payment = sharedDb.createCheckoutPayment(
        user.id,
        parsed.data.packId,
        envConfig.paymentMode === 'sandbox' ? 'textswap-sandbox' : 'textswap-gateway',
        envConfig.paymentMode
      );
      res.status(201).json({
        payment,
        paymentMode: envConfig.paymentMode,
        sandboxSimulatorAvailable: envConfig.paymentMode === 'sandbox',
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Checkout initialization failed.',
      });
    }
  });

  // Sandbox payment simulator helper: disabled in production, signs and executes real idempotent webhook logic
  app.post('/api/payments/sandbox-complete', (req, res) => {
    if (envConfig.paymentMode !== 'sandbox') {
      res.status(403).json({ error: 'Sandbox payment completion is disabled in production.' });
      return;
    }
    const user = getAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const providerPaymentId =
      typeof req.body?.providerPaymentId === 'string' ? req.body.providerPaymentId.trim() : '';
    const status = req.body?.status === 'failed' ? 'failed' : 'paid';
    const eventId =
      typeof req.body?.eventId === 'string' && req.body.eventId.trim()
        ? req.body.eventId.trim()
        : `evt_sbx_${providerPaymentId}`;

    const payment = sharedDb.getPaymentByProviderId(providerPaymentId);
    if (!payment || payment.userId !== user.id) {
      res.status(404).json({ error: 'Sandbox payment record not found for your account.' });
      return;
    }

    const payload = JSON.stringify({ eventId, providerPaymentId, status });
    const signature = signWebhookPayload(payload, envConfig.paymentWebhookSecret);
    if (!verifyWebhookSignature(payload, signature, envConfig.paymentWebhookSecret)) {
      res.status(500).json({ error: 'Sandbox webhook signing check failed.' });
      return;
    }

    const result = sharedDb.applyPaymentWebhook({ eventId, providerPaymentId, status });
    res.json({
      ok: true,
      duplicate: result.duplicate,
      payment: result.payment,
      creditsAvailable: result.creditsAvailable,
      mode: 'sandbox',
    });
  });

  // Production & staging payment webhook receiver: HMAC-SHA256 verified & idempotent
  app.post('/api/payments/webhook', (req, res) => {
    const rawBody =
      (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});
    const signatureHeader = req.header('x-textswap-signature');

    if (
      !verifyWebhookSignature(
        rawBody,
        signatureHeader,
        envConfig.paymentWebhookSecret
      )
    ) {
      res.status(401).json({ error: 'Invalid payment webhook signature.' });
      return;
    }

    const parsed = WebhookBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Malformed webhook payload.' });
      return;
    }

    try {
      const result = sharedDb.applyPaymentWebhook(parsed.data);
      res.json({
        ok: true,
        duplicate: result.duplicate,
        payment: result.payment,
        creditsAvailable: result.creditsAvailable,
      });
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Webhook processing failed.',
      });
    }
  });

  // -------- DEV TOOLS & ADMIN/TESTER ENDPOINTS (Stage 8) --------
  app.post('/api/dev/grant-credits', (req, res) => {
    if (!envConfig.devToolsEnabled) {
      res.status(403).json({ error: 'Dev grant-credits endpoint is disabled in production.' });
      return;
    }
    const actor = getAuthenticatedUser(req);
    if (!actor || (actor.role !== 'admin' && actor.role !== 'tester')) {
      res.status(403).json({
        error: 'Admin or tester role is required to grant dev credits.',
      });
      return;
    }

    const parsed = DevGrantCreditsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide targetEmail and positive integer amount.' });
      return;
    }

    const target = sharedDb.getUserByEmail(parsed.data.targetEmail);
    if (!target) {
      res.status(404).json({ error: 'Target account not found.' });
      return;
    }

    const nextCredits = sharedDb.grantOrRefundCredits(
      target.id,
      parsed.data.amount,
      'grant',
      `[${actor.role}:${actor.email}] ${parsed.data.reason}`
    );

    res.json({
      ok: true,
      targetEmail: target.email,
      creditsGranted: parsed.data.amount,
      creditsAvailable: nextCredits,
    });
  });

  app.get('/api/dev/audit-logs', (req, res) => {
    if (!envConfig.devToolsEnabled) {
      res.status(403).json({ error: 'Audit logs viewer is disabled in production.' });
      return;
    }
    const actor = getAuthenticatedUser(req);
    if (!actor || (actor.role !== 'admin' && actor.role !== 'tester')) {
      res.status(403).json({ error: 'Admin or tester role required.' });
      return;
    }
    res.json({ logs: sharedDb.listAuditLogs(30) });
  });

  // -------- STAGE 7: DOCUMENT SAFETY SCREENING --------
  app.post('/api/screen-document', rateLimit(30), async (req, res) => {
    try {
      const parsed = ScreenDocSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid document screening request.' });
        return;
      }

      const imageBuffer = Buffer.from(parsed.data.imageBase64, 'base64');
      await validateImageBuffer(imageBuffer);
      const imageHash = sha256Short(imageBuffer);

      const ocr = await recognizeWithTesseract(imageBuffer);
      const safety = classifyDocumentSafety(ocr.text, parsed.data.fileName);

      const user = getAuthenticatedUser(req);
      sharedDb.recordAuditLog({
        userId: user?.id ?? null,
        action: 'screen_upload',
        imageHash,
        documentClass: safety.documentClass,
        outcome: safety.allowedForEdit ? 'allowed' : 'blocked',
        details: safety.allowedForEdit
          ? 'Cleared on upload; original processed strictly in memory'
          : `Blocked signals: ${safety.matchedSignals.join(', ')}`,
      });

      res.json(safety);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Document safety check failed.';
      res.status(400).json({ error: message });
    }
  });

  // -------- STAGE 2: FAST CROP OCR --------
  app.post('/api/ocr', rateLimit(40), async (req, res) => {
    try {
      const parsed = OcrEndpointRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid OCR request payload.' });
        return;
      }

      const imageBuffer = Buffer.from(parsed.data.imageBase64, 'base64');
      await validateImageBuffer(imageBuffer);

      const { cropBase64 } = await cropRegionToPngBase64(
        imageBuffer,
        parsed.data.box.leftPct,
        parsed.data.box.topPct,
        parsed.data.box.widthPct,
        parsed.data.box.heightPct
      );

      const requestedLang: OcrLanguageId = parsed.data.language ?? 'auto';
      const text = await runCropOcr(cropBase64, 'image/png', requestedLang);
      res.json({ boxId: parsed.data.box.id, text });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'OCR failed.';
      res.status(500).json({ error: message });
    }
  });

  // -------- STAGE 3: FONT DETECTION (ALLOWED ON ANY IMAGE) --------
  app.post('/api/analyze', rateLimit(80), async (req, res) => {
    try {
      const parsed = AnalyzeEndpointRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid analyze request.',
          details: parsed.error.flatten(),
        });
        return;
      }

      const imageBuffer = Buffer.from(parsed.data.imageBase64, 'base64');
      const { width: imgW, height: imgH } = await validateImageBuffer(imageBuffer);
      const requestedLang: OcrLanguageId = parsed.data.language ?? 'auto';
      const analyses: SelectionAnalysisResult[] = [];

      for (const box of parsed.data.selections) {
        const { cropBase64 } = await cropRegionToPngBase64(
          imageBuffer,
          box.leftPct,
          box.topPct,
          box.widthPct,
          box.heightPct
        );

        const result = await analyzeSelectionTypography(
          cropBase64,
          parsed.data.imageBase64,
          parsed.data.mimeType,
          box,
          imgW,
          imgH,
          requestedLang
        );
        analyses.push(result);
      }

      res.json({ analyses });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Font analysis failed.';
      res.status(500).json({ error: message });
    }
  });

  // -------- STAGE 4, 5, 6, 7: SAFE EDIT + EXPORT + AI METADATA + AUTO-REFUND --------
  app.post('/api/edit', rateLimit(15), async (req, res) => {
    const authUser = getAuthenticatedUser(req);
    const guestSessionId = getGuestSessionId(req);

    const getCurrentCredits = () =>
      authUser
        ? (sharedDb.getUserById(authUser.id)?.credits ?? 0)
        : sharedCreditLedger.getAccount(guestSessionId).creditsAvailable;

    try {
      const parsed = EditEndpointRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid edit request.',
          details: parsed.error.flatten(),
        });
        return;
      }

      const imageBuffer = Buffer.from(parsed.data.imageBase64, 'base64');
      const { width: imgW, height: imgH } = await validateImageBuffer(imageBuffer);
      const imageHash = sha256Short(imageBuffer);

      // Stage 7 enforcement: screen image before allowing edits (font detection remains allowed)
      const fullOcr = await recognizeWithTesseract(imageBuffer);
      const safety = classifyDocumentSafety(fullOcr.text);
      if (!safety.allowedForEdit) {
        sharedDb.recordAuditLog({
          userId: authUser?.id ?? null,
          action: 'edit_attempt',
          imageHash,
          documentClass: safety.documentClass,
          outcome: 'blocked',
          details: `Edit blocked (${safety.matchedSignals.join(', ')})`,
        });
        res.status(403).json({
          error: safety.reason,
          documentBlocked: true,
          documentClass: safety.documentClass,
          creditsAvailable: getCurrentCredits(),
        });
        return;
      }

      const exportResolution = parsed.data.exportOptions?.resolution ?? 'original';
      const exportFormat = parsed.data.exportOptions?.format ?? 'png';
      const creditCost =
        exportResolution === '4k' ? FOUR_K_EDIT_CREDITS : STANDARD_EDIT_CREDITS;
      const targetLongEdge = RESOLUTION_LONG_EDGE[exportResolution];

      const requestedLang: OcrLanguageId = parsed.data.language ?? 'auto';
      let selections = parsed.data.selections;

      if (parsed.data.mode === 'instruction') {
        if (!parsed.data.instruction.trim()) {
          res.status(400).json({ error: 'Please describe your text edit first.' });
          return;
        }
        let located;
        try {
          located = await locateInstructionEdit(
            parsed.data.imageBase64,
            parsed.data.mimeType,
            parsed.data.instruction,
            imgW,
            imgH,
            requestedLang
          );
        } catch (locErr) {
          res.status(400).json({
            error:
              locErr instanceof Error
                ? locErr.message
                : 'Could not locate target text from instruction.',
          });
          return;
        }
        selections = [
          {
            id: 'sel-instruction-1',
            leftPct: located.leftPct,
            topPct: located.topPct,
            widthPct: located.widthPct,
            heightPct: located.heightPct,
            originalText: located.originalText,
            replacementText: located.replacementText,
          },
        ];
      }

      if (selections.length === 0) {
        res.status(400).json({
          error: 'Add at least one selection box or describe your edit.',
        });
        return;
      }

      const renderItems: Array<{
        selectionId: string;
        boxPct: { leftPct: number; topPct: number; widthPct: number; heightPct: number };
        replacementText: string;
        style: SelectionRenderStyle;
      }> = [];

      for (const sel of selections) {
        let style: SelectionRenderStyle;
        if (sel.analysis) {
          style = {
            fontFamily: sel.overrideFontFamily || sel.analysis.matchedFontFamily,
            classification: sel.analysis.classification,
            weight: sel.overrideWeight ?? sel.analysis.weight,
            italic: sel.overrideItalic ?? sel.analysis.italic,
            allCaps: sel.analysis.allCaps,
            letterSpacingEm: sel.analysis.letterSpacingEm,
            lineHeight: sel.analysis.lineHeight,
            fontSizePx: sel.analysis.fontSizePx,
            textColorHex: sel.overrideTextColorHex || sel.analysis.textColorHex,
            backgroundColorHex: sel.analysis.backgroundColorHex,
            alignment: sel.analysis.alignment,
            quadCorners: sel.analysis.quadCorners,
          };
        } else {
          const { cropBase64 } = await cropRegionToPngBase64(
            imageBuffer,
            sel.leftPct,
            sel.topPct,
            sel.widthPct,
            sel.heightPct
          );
          const analyzed = await analyzeSelectionTypography(
            cropBase64,
            parsed.data.imageBase64,
            parsed.data.mimeType,
            {
              id: sel.id,
              leftPct: sel.leftPct,
              topPct: sel.topPct,
              widthPct: sel.widthPct,
              heightPct: sel.heightPct,
              originalText: sel.originalText ?? '',
              replacementText: sel.replacementText,
            },
            imgW,
            imgH,
            requestedLang
          );
          style = {
            fontFamily: sel.overrideFontFamily || analyzed.matchedFontFamily,
            classification: analyzed.classification,
            weight: sel.overrideWeight ?? analyzed.weight,
            italic: sel.overrideItalic ?? analyzed.italic,
            allCaps: analyzed.allCaps,
            letterSpacingEm: analyzed.letterSpacingEm,
            lineHeight: analyzed.lineHeight,
            fontSizePx: analyzed.fontSizePx,
            textColorHex: sel.overrideTextColorHex || analyzed.textColorHex,
            backgroundColorHex: analyzed.backgroundColorHex,
            alignment: analyzed.alignment,
            quadCorners: analyzed.quadCorners,
          };
        }

        renderItems.push({
          selectionId: sel.id,
          boxPct: {
            leftPct: sel.leftPct,
            topPct: sel.topPct,
            widthPct: sel.widthPct,
            heightPct: sel.heightPct,
          },
          replacementText: sel.replacementText,
          style,
        });
      }

      // Pre-check at original scale first so collision warnings never waste credits
      const preCheck = await renderSelectionsIntoImage(
        imageBuffer,
        renderItems,
        0,
        exportFormat,
        targetLongEdge
      );
      const collidedPlan = preCheck.plans.find((p) => p.plan.collisionDetected);
      if (collidedPlan) {
        res.status(422).json({
          error:
            collidedPlan.plan.warning ??
            'Replacement text overflows and collides with another element.',
          collision: {
            selectionId: collidedPlan.selectionId,
            suggestedShortText: collidedPlan.plan.suggestedShortText,
          },
          creditsAvailable: getCurrentCredits(),
        });
        return;
      }

      // Charge credits atomically
      let remainingCredits = 0;
      if (authUser) {
        const charge = sharedDb.chargeCredits(
          authUser.id,
          creditCost,
          `Image text edit (${exportResolution}, ${exportFormat})`
        );
        if (!charge.ok) {
          res.status(402).json({
            error: charge.error,
            creditsAvailable: charge.credits,
          });
          return;
        }
        remainingCredits = charge.credits;
      } else {
        const charge = sharedCreditLedger.chargeForEdit(guestSessionId, creditCost);
        if (!charge.ok) {
          res.status(402).json({
            error: charge.error,
            creditsAvailable: charge.balance,
          });
          return;
        }
        remainingCredits = charge.balance;
      }

      // OCR verification with up to 2 retries, then auto-refund if mismatch persists
      let currentOutput = preCheck;
      let ocrVerified = false;
      let attemptsUsed = 0;

      for (let attempt = 0; attempt <= 2; attempt++) {
        attemptsUsed = attempt + 1;
        if (attempt > 0) {
          currentOutput = await renderSelectionsIntoImage(
            imageBuffer,
            renderItems,
            attempt,
            exportFormat,
            targetLongEdge
          );
        }

        let allMatched = true;
        for (let i = 0; i < renderItems.length; i++) {
          const maskBox = currentOutput.expandedMaskBoxes[i];
          if (!maskBox) continue;

          const { cropBase64 } = await cropRegionToPngBase64(
            currentOutput.outputBuffer,
            (maskBox.left / currentOutput.outputWidth) * 100,
            (maskBox.top / currentOutput.outputHeight) * 100,
            (maskBox.width / currentOutput.outputWidth) * 100,
            (maskBox.height / currentOutput.outputHeight) * 100
          );

          const verifyLang = inferTesseractLangFromText(
            renderItems[i].replacementText,
            requestedLang
          );
          const observedText = await runCropOcr(
            cropBase64,
            'image/png',
            requestedLang,
            verifyLang
          );
          if (!ocrMatchesRequested(observedText, renderItems[i].replacementText)) {
            allMatched = false;
            break;
          }
        }

        if (allMatched) {
          ocrVerified = true;
          break;
        }
      }

      if (!ocrVerified) {
        const refundedBalance = authUser
          ? sharedDb.grantOrRefundCredits(
              authUser.id,
              creditCost,
              'refund',
              'Automatic refund: OCR verification failed after 2 retries'
            )
          : sharedCreditLedger.refundForEdit(
              guestSessionId,
              creditCost,
              'Automatic refund: OCR verification did not match requested replacement text after 2 retries.'
            );

        sharedDb.recordAuditLog({
          userId: authUser?.id ?? null,
          action: 'edit_attempt',
          imageHash,
          documentClass: safety.documentClass,
          outcome: 'refunded',
          details: `Auto-refunded ${creditCost} credits after OCR mismatch`,
        });

        res.status(422).json({
          error: `Edited text could not be verified by OCR after 2 retries. Your ${creditCost} credits have been automatically refunded.`,
          refunded: true,
          creditsRefunded: creditCost,
          creditsAvailable: refundedBalance,
          attemptsUsed,
        });
        return;
      }

      const outputMime =
        exportFormat === 'jpeg'
          ? 'image/jpeg'
          : exportFormat === 'webp'
          ? 'image/webp'
          : 'image/png';
      const editedBase64 = currentOutput.outputBuffer.toString('base64');

      let savedRecentImages = undefined;
      if (authUser) {
        // Store thumbnail-friendly WebP copy in recent_images if output is large (4K) so DB stays snappy
        const previewBuf =
          exportResolution === '4k'
            ? await encodeBufferWithAiMetadata(currentOutput.outputBuffer, 'webp', 'hd')
            : currentOutput.outputBuffer;
        const previewMime = exportResolution === '4k' ? 'image/webp' : outputMime;
        const previewDataUrl = `data:${previewMime};base64,${previewBuf.toString('base64')}`;
        const summaryTitle = selections
          .map((s) => s.replacementText.trim())
          .filter(Boolean)
          .join(' · ')
          .slice(0, 64) || 'Edited image';

        sharedDb.saveRecentImage({
          userId: authUser.id,
          title: summaryTitle,
          format: exportFormat,
          resolution: exportResolution,
          imageDataUrl: previewDataUrl,
        });
        savedRecentImages = sharedDb.listRecentImages(authUser.id);
      }

      sharedDb.recordAuditLog({
        userId: authUser?.id ?? null,
        action: 'edit_complete',
        imageHash,
        documentClass: safety.documentClass,
        outcome: 'completed',
        details: `Resolution=${exportResolution}, Format=${exportFormat}, EphemeralOriginalPurged=true`,
      });

      res.json({
        editedImageBase64: editedBase64,
        mimeType: outputMime,
        resolution: exportResolution,
        format: exportFormat,
        outputWidth: currentOutput.outputWidth,
        outputHeight: currentOutput.outputHeight,
        aiMetadataEmbedded: true,
        upscaleNote:
          exportResolution !== 'original'
            ? 'Upscaling resizes the background cleanly without inventing original camera detail; text is re-rendered sharply.'
            : null,
        ocrVerified: true,
        attemptsUsed,
        creditsSpent: creditCost,
        creditsAvailable: remainingCredits,
        savedToAccount: Boolean(authUser),
        recentImages: savedRecentImages,
        plans: currentOutput.plans.map((p) => ({
          selectionId: p.selectionId,
          lines: p.plan.lines,
          fontSizePx: Math.round(p.plan.fontSizePx * 10) / 10,
          usedScaleRatio: p.plan.usedScaleRatio,
          expandedDownward: p.plan.expandedDownward,
        })),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Edit pipeline failed.';
      res.status(500).json({ error: message });
    }
  });

  // -------- STAGE 5: FORMAT & RESOLUTION EXPORT WITH AI METADATA --------
  app.post('/api/export', rateLimit(25), async (req, res) => {
    try {
      const parsed = ExportEndpointRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid export options.' });
        return;
      }

      const sourceBuf = Buffer.from(parsed.data.imageBase64, 'base64');
      await validateImageBuffer(sourceBuf);

      const exportedBuf = await encodeBufferWithAiMetadata(
        sourceBuf,
        parsed.data.format,
        parsed.data.resolution
      );
      const outMeta = await getImageDimensions(exportedBuf);
      const mimeType =
        parsed.data.format === 'jpeg'
          ? 'image/jpeg'
          : parsed.data.format === 'webp'
          ? 'image/webp'
          : 'image/png';

      res.json({
        exportedImageBase64: exportedBuf.toString('base64'),
        mimeType,
        format: parsed.data.format,
        resolution: parsed.data.resolution,
        outputWidth: outMeta.width,
        outputHeight: outMeta.height,
        aiMetadataEmbedded: true,
        upscaleNote:
          parsed.data.resolution !== 'original'
            ? 'Upscaling resizes the background cleanly without inventing original camera detail; text stays sharp.'
            : null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Export failed.';
      res.status(400).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `TextSwap server listening on http://localhost:${PORT} [env=${envConfig.appEnv}, payments=${envConfig.paymentMode}, devTools=${envConfig.devToolsEnabled}]`
    );
  });
}

startServer();
