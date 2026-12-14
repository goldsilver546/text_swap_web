import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { resolveEnvConfig } from './envConfig.ts';

export type UserRole = 'user' | 'tester' | 'admin';

export interface UserRecord {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  credits: number;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  userId: string;
  packId: string;
  packName: string;
  creditsGranted: number;
  amountCents: number;
  currency: string;
  provider: string;
  providerPaymentId: string;
  webhookEventId: string | null;
  status: 'pending' | 'paid' | 'failed';
  mode: 'sandbox' | 'live';
  createdAt: string;
  paidAt: string | null;
}

export interface RecentImageRecord {
  id: string;
  userId: string;
  title: string;
  format: string;
  resolution: string;
  imageDataUrl: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  userId: string | null;
  action: string;
  imageHash: string;
  documentClass: string;
  outcome: 'allowed' | 'blocked' | 'completed' | 'refunded';
  details: string;
  createdAt: string;
}

export const CREDIT_PACKS = [
  {
    id: 'starter-pack',
    name: 'Starter Pack',
    credits: 100,
    amountCents: 900,
    currency: 'USD',
  },
  {
    id: 'studio-pack',
    name: 'Studio Pack',
    credits: 500,
    amountCents: 3500,
    currency: 'USD',
  },
] as const;

export const SEED_DEMO_PASSWORD = 'TextSwapDemo!2026';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export class AppDatabase {
  private db: DatabaseSync;
  private sessionSecret: string;

  constructor(sqlitePath?: string, sessionSecret?: string) {
    const config = resolveEnvConfig();
    const targetPath = sqlitePath ?? config.sqlitePath;
    this.sessionSecret = sessionSecret ?? config.sessionSecret;

    if (targetPath !== ':memory:') {
      const dir = path.dirname(path.resolve(process.cwd(), targetPath));
      fs.mkdirSync(dir, { recursive: true });
      this.db = new DatabaseSync(path.resolve(process.cwd(), targetPath));
    } else {
      this.db = new DatabaseSync(':memory:');
    }

    this.initSchema();
    if (config.devToolsEnabled) {
      this.seedDevAccounts();
    }
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        credits INTEGER NOT NULL DEFAULT 20,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS credit_transactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        amount INTEGER NOT NULL,
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS payments (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        pack_id TEXT NOT NULL,
        pack_name TEXT NOT NULL,
        credits_granted INTEGER NOT NULL,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        provider TEXT NOT NULL,
        provider_payment_id TEXT NOT NULL UNIQUE,
        webhook_event_id TEXT UNIQUE,
        status TEXT NOT NULL,
        mode TEXT NOT NULL,
        created_at TEXT NOT NULL,
        paid_at TEXT
      );

      CREATE TABLE IF NOT EXISTS recent_images (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        format TEXT NOT NULL,
        resolution TEXT NOT NULL,
        image_data_url TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        action TEXT NOT NULL,
        image_hash TEXT NOT NULL,
        document_class TEXT NOT NULL,
        outcome TEXT NOT NULL,
        details TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  seedDevAccounts(): void {
    const seeds: Array<{
      id: string;
      email: string;
      name: string;
      role: UserRole;
      credits: number;
    }> = [
      {
        id: 'seed-zero',
        email: 'zero@textswap.test',
        name: 'Zero Credit User',
        role: 'user',
        credits: 0,
      },
      {
        id: 'seed-starter',
        email: 'starter@textswap.test',
        name: 'Starter Credit User',
        role: 'user',
        credits: 20,
      },
      {
        id: 'seed-tester',
        email: 'tester@textswap.test',
        name: 'Admin Tester',
        role: 'tester',
        credits: 1000,
      },
    ];

    const checkStmt = this.db.prepare('SELECT id FROM users WHERE email = ?');
    const insertStmt = this.db.prepare(
      'INSERT INTO users (id, email, name, password_hash, role, credits, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );

    const passwordHash = hashPassword(SEED_DEMO_PASSWORD);
    const now = new Date().toISOString();

    for (const seed of seeds) {
      const exists = checkStmt.get(seed.email);
      if (!exists) {
        insertStmt.run(
          seed.id,
          seed.email,
          seed.name,
          passwordHash,
          seed.role,
          seed.credits,
          now
        );
      }
    }
  }

  signSessionToken(user: UserRecord): string {
    const payload = Buffer.from(
      JSON.stringify({
        sub: user.id,
        email: user.email,
        role: user.role,
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      })
    ).toString('base64url');

    const sig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  verifySessionToken(token: string): UserRecord | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;

    const expectedSig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(payloadB64)
      .digest('base64url');

    const a = Buffer.from(sigB64);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    try {
      const parsed = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8')
      ) as { sub: string; exp: number };
      if (!parsed.sub || Date.now() > parsed.exp) return null;
      return this.getUserById(parsed.sub);
    } catch {
      return null;
    }
  }

  getUserById(userId: string): UserRecord | null {
    const row = this.db
      .prepare(
        'SELECT id, email, name, role, credits, created_at FROM users WHERE id = ?'
      )
      .get(userId) as
      | {
          id: string;
          email: string;
          name: string;
          role: UserRole;
          credits: number;
          created_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      credits: row.credits,
      createdAt: row.created_at,
    };
  }

  getUserByEmail(email: string): UserRecord | null {
    const row = this.db
      .prepare(
        'SELECT id, email, name, role, credits, created_at FROM users WHERE email = ?'
      )
      .get(email.trim().toLowerCase()) as
      | {
          id: string;
          email: string;
          name: string;
          role: UserRole;
          credits: number;
          created_at: string;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      credits: row.credits,
      createdAt: row.created_at,
    };
  }

  listSeedUsers(): UserRecord[] {
    const rows = this.db
      .prepare(
        "SELECT id, email, name, role, credits, created_at FROM users WHERE id LIKE 'seed-%' ORDER BY credits ASC"
      )
      .all() as Array<{
      id: string;
      email: string;
      name: string;
      role: UserRole;
      credits: number;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      role: r.role,
      credits: r.credits,
      createdAt: r.created_at,
    }));
  }

  registerUser(
    email: string,
    password: string,
    name: string
  ): { user: UserRecord; token: string } {
    const cleanEmail = email.trim().toLowerCase();
    const existing = this.getUserByEmail(cleanEmail);
    if (existing) {
      throw new Error('An account with this email already exists.');
    }

    const id = `usr-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const hash = hashPassword(password);

    // 1 free edit (20 credits) granted automatically on signup without card
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          'INSERT INTO users (id, email, name, password_hash, role, credits, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run(id, cleanEmail, name.trim() || cleanEmail.split('@')[0], hash, 'user', 20, now);

      this.db
        .prepare(
          'INSERT INTO credit_transactions (id, user_id, type, amount, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(
          `tx-${crypto.randomUUID()}`,
          id,
          'grant',
          20,
          'Welcome bonus: 1 free edit (no card required)',
          now
        );
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const user = this.getUserById(id)!;
    return { user, token: this.signSessionToken(user) };
  }

  loginUser(
    email: string,
    password: string
  ): { user: UserRecord; token: string } | null {
    const row = this.db
      .prepare(
        'SELECT id, email, name, password_hash, role, credits, created_at FROM users WHERE email = ?'
      )
      .get(email.trim().toLowerCase()) as
      | {
          id: string;
          email: string;
          name: string;
          password_hash: string;
          role: UserRole;
          credits: number;
          created_at: string;
        }
      | undefined;

    if (!row) return null;
    if (!verifyPassword(password, row.password_hash)) return null;

    const user: UserRecord = {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role,
      credits: row.credits,
      createdAt: row.created_at,
    };
    return { user, token: this.signSessionToken(user) };
  }

  chargeCredits(
    userId: string,
    amount: number,
    reason: string
  ): { ok: true; credits: number } | { ok: false; credits: number; error: string } {
    const user = this.getUserById(userId);
    if (!user) {
      return { ok: false, credits: 0, error: 'Account not found.' };
    }
    if (user.credits < amount) {
      return {
        ok: false,
        credits: user.credits,
        error: `Insufficient credits (${user.credits} available, ${amount} required).`,
      };
    }

    const now = new Date().toISOString();
    this.db.exec('BEGIN');
    try {
      const updated = this.db
        .prepare(
          'UPDATE users SET credits = credits - ? WHERE id = ? AND credits >= ?'
        )
        .run(amount, userId, amount);

      if (updated.changes === 0) {
        this.db.exec('ROLLBACK');
        const fresh = this.getUserById(userId);
        return {
          ok: false,
          credits: fresh?.credits ?? 0,
          error: 'Insufficient credits.',
        };
      }

      this.db
        .prepare(
          'INSERT INTO credit_transactions (id, user_id, type, amount, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(`tx-${crypto.randomUUID()}`, userId, 'debit', -amount, reason, now);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const nextUser = this.getUserById(userId)!;
    return { ok: true, credits: nextUser.credits };
  }

  grantOrRefundCredits(
    userId: string,
    amount: number,
    type: 'refund' | 'grant',
    reason: string
  ): number {
    const now = new Date().toISOString();
    this.db.exec('BEGIN');
    try {
      const res = this.db
        .prepare('UPDATE users SET credits = credits + ? WHERE id = ?')
        .run(amount, userId);

      if (res.changes === 0) {
        throw new Error('Target user not found.');
      }

      this.db
        .prepare(
          'INSERT INTO credit_transactions (id, user_id, type, amount, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(`tx-${crypto.randomUUID()}`, userId, type, amount, reason, now);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return this.getUserById(userId)!.credits;
  }

  createCheckoutPayment(
    userId: string,
    packId: string,
    provider: string,
    mode: 'sandbox' | 'live'
  ): PaymentRecord {
    const pack = CREDIT_PACKS.find((p) => p.id === packId);
    if (!pack) {
      throw new Error('Unknown credit pack.');
    }

    const id = `pay-${crypto.randomUUID()}`;
    const providerPaymentId = `${mode === 'sandbox' ? 'sbx' : 'live'}_${crypto
      .randomBytes(8)
      .toString('hex')}`;
    const now = new Date().toISOString();

    this.db
      .prepare(
        'INSERT INTO payments (id, user_id, pack_id, pack_name, credits_granted, amount_cents, currency, provider, provider_payment_id, webhook_event_id, status, mode, created_at, paid_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, NULL)'
      )
      .run(
        id,
        userId,
        pack.id,
        pack.name,
        pack.credits,
        pack.amountCents,
        pack.currency,
        provider,
        providerPaymentId,
        'pending',
        mode,
        now
      );

    return this.getPaymentByProviderId(providerPaymentId)!;
  }

  getPaymentByProviderId(providerPaymentId: string): PaymentRecord | null {
    const row = this.db
      .prepare('SELECT * FROM payments WHERE provider_payment_id = ?')
      .get(providerPaymentId) as
      | {
          id: string;
          user_id: string;
          pack_id: string;
          pack_name: string;
          credits_granted: number;
          amount_cents: number;
          currency: string;
          provider: string;
          provider_payment_id: string;
          webhook_event_id: string | null;
          status: 'pending' | 'paid' | 'failed';
          mode: 'sandbox' | 'live';
          created_at: string;
          paid_at: string | null;
        }
      | undefined;

    if (!row) return null;
    return {
      id: row.id,
      userId: row.user_id,
      packId: row.pack_id,
      packName: row.pack_name,
      creditsGranted: row.credits_granted,
      amountCents: row.amount_cents,
      currency: row.currency,
      provider: row.provider,
      providerPaymentId: row.provider_payment_id,
      webhookEventId: row.webhook_event_id,
      status: row.status,
      mode: row.mode,
      createdAt: row.created_at,
      paidAt: row.paid_at,
    };
  }

  listPaymentsForUser(userId: string): PaymentRecord[] {
    const rows = this.db
      .prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(userId) as Array<{
      id: string;
      user_id: string;
      pack_id: string;
      pack_name: string;
      credits_granted: number;
      amount_cents: number;
      currency: string;
      provider: string;
      provider_payment_id: string;
      webhook_event_id: string | null;
      status: 'pending' | 'paid' | 'failed';
      mode: 'sandbox' | 'live';
      created_at: string;
      paid_at: string | null;
    }>;

    return rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      packId: row.pack_id,
      packName: row.pack_name,
      creditsGranted: row.credits_granted,
      amountCents: row.amount_cents,
      currency: row.currency,
      provider: row.provider,
      providerPaymentId: row.provider_payment_id,
      webhookEventId: row.webhook_event_id,
      status: row.status,
      mode: row.mode,
      createdAt: row.created_at,
      paidAt: row.paid_at,
    }));
  }

  /**
   * Idempotent webhook processor:
   * - Checks if `webhookEventId` was already processed OR if payment is already `paid`.
   * - Atomically marks payment paid and grants credits exactly once.
   */
  applyPaymentWebhook(params: {
    eventId: string;
    providerPaymentId: string;
    status: 'paid' | 'failed';
  }): { duplicate: boolean; payment: PaymentRecord; creditsAvailable: number } {
    const existingByEvent = this.db
      .prepare('SELECT provider_payment_id FROM payments WHERE webhook_event_id = ?')
      .get(params.eventId) as { provider_payment_id: string } | undefined;

    if (existingByEvent) {
      const payment = this.getPaymentByProviderId(existingByEvent.provider_payment_id)!;
      const user = this.getUserById(payment.userId);
      return {
        duplicate: true,
        payment,
        creditsAvailable: user?.credits ?? 0,
      };
    }

    const payment = this.getPaymentByProviderId(params.providerPaymentId);
    if (!payment) {
      throw new Error('Payment record not found.');
    }

    if (payment.status === 'paid') {
      const user = this.getUserById(payment.userId);
      return {
        duplicate: true,
        payment,
        creditsAvailable: user?.credits ?? 0,
      };
    }

    const now = new Date().toISOString();
    this.db.exec('BEGIN');
    try {
      if (params.status === 'paid') {
        const res = this.db
          .prepare(
            "UPDATE payments SET status = 'paid', webhook_event_id = ?, paid_at = ? WHERE provider_payment_id = ? AND status = 'pending'"
          )
          .run(params.eventId, now, params.providerPaymentId);

        if (res.changes === 0) {
          this.db.exec('ROLLBACK');
          const freshPayment = this.getPaymentByProviderId(params.providerPaymentId)!;
          const user = this.getUserById(freshPayment.userId);
          return {
            duplicate: true,
            payment: freshPayment,
            creditsAvailable: user?.credits ?? 0,
          };
        }

        this.db
          .prepare('UPDATE users SET credits = credits + ? WHERE id = ?')
          .run(payment.creditsGranted, payment.userId);

        this.db
          .prepare(
            'INSERT INTO credit_transactions (id, user_id, type, amount, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          )
          .run(
            `tx-${crypto.randomUUID()}`,
            payment.userId,
            'purchase',
            payment.creditsGranted,
            `Purchased ${payment.packName} (${payment.mode})`,
            now
          );
      } else {
        this.db
          .prepare(
            "UPDATE payments SET status = 'failed', webhook_event_id = ? WHERE provider_payment_id = ? AND status = 'pending'"
          )
          .run(params.eventId, params.providerPaymentId);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    const updatedPayment = this.getPaymentByProviderId(params.providerPaymentId)!;
    const updatedUser = this.getUserById(updatedPayment.userId);
    return {
      duplicate: false,
      payment: updatedPayment,
      creditsAvailable: updatedUser?.credits ?? 0,
    };
  }

  saveRecentImage(params: {
    userId: string;
    title: string;
    format: string;
    resolution: string;
    imageDataUrl: string;
  }): RecentImageRecord {
    const id = `img-${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          'INSERT INTO recent_images (id, user_id, title, format, resolution, image_data_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          id,
          params.userId,
          params.title,
          params.format,
          params.resolution,
          params.imageDataUrl,
          now
        );

      // Retain strictly last 6 edited results per account
      this.db
        .prepare(
          `DELETE FROM recent_images WHERE user_id = ? AND id NOT IN (
            SELECT id FROM recent_images WHERE user_id = ? ORDER BY created_at DESC LIMIT 6
          )`
        )
        .run(params.userId, params.userId);

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return {
      id,
      userId: params.userId,
      title: params.title,
      format: params.format,
      resolution: params.resolution,
      imageDataUrl: params.imageDataUrl,
      createdAt: now,
    };
  }

  listRecentImages(userId: string): RecentImageRecord[] {
    const rows = this.db
      .prepare(
        'SELECT id, user_id, title, format, resolution, image_data_url, created_at FROM recent_images WHERE user_id = ? ORDER BY created_at DESC LIMIT 6'
      )
      .all(userId) as Array<{
      id: string;
      user_id: string;
      title: string;
      format: string;
      resolution: string;
      image_data_url: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      title: r.title,
      format: r.format,
      resolution: r.resolution,
      imageDataUrl: r.image_data_url,
      createdAt: r.created_at,
    }));
  }

  clearRecentImages(userId: string): void {
    this.db.prepare('DELETE FROM recent_images WHERE user_id = ?').run(userId);
  }

  recordAuditLog(params: {
    userId: string | null;
    action: string;
    imageHash: string;
    documentClass: string;
    outcome: AuditLogRecord['outcome'];
    details: string;
  }): AuditLogRecord {
    const id = `aud-${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    this.db
      .prepare(
        'INSERT INTO audit_logs (id, user_id, action, image_hash, document_class, outcome, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        id,
        params.userId,
        params.action,
        params.imageHash,
        params.documentClass,
        params.outcome,
        params.details,
        now
      );

    return {
      id,
      userId: params.userId,
      action: params.action,
      imageHash: params.imageHash,
      documentClass: params.documentClass,
      outcome: params.outcome,
      details: params.details,
      createdAt: now,
    };
  }

  listAuditLogs(limit = 30): AuditLogRecord[] {
    const rows = this.db
      .prepare(
        'SELECT id, user_id, action, image_hash, document_class, outcome, details, created_at FROM audit_logs ORDER BY created_at DESC LIMIT ?'
      )
      .all(limit) as Array<{
      id: string;
      user_id: string | null;
      action: string;
      image_hash: string;
      document_class: string;
      outcome: AuditLogRecord['outcome'];
      details: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      action: r.action,
      imageHash: r.image_hash,
      documentClass: r.document_class,
      outcome: r.outcome,
      details: r.details,
      createdAt: r.created_at,
    }));
  }
}

export const sharedDb = new AppDatabase();
