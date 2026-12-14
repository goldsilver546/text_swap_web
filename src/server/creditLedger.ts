export const EDIT_COST_CREDITS = 20;
export const DEFAULT_INITIAL_CREDITS = 60;

export interface CreditTransaction {
  id: string;
  sessionId: string;
  type: 'grant' | 'debit' | 'refund';
  amount: number;
  reason: string;
  createdAt: string;
}

export interface CreditAccountState {
  sessionId: string;
  creditsAvailable: number;
  costPerEdit: number;
  transactions: CreditTransaction[];
}

export class CreditLedger {
  private balances = new Map<string, number>();
  private history = new Map<string, CreditTransaction[]>();

  private ensureAccount(sessionId: string): void {
    if (!this.balances.has(sessionId)) {
      this.balances.set(sessionId, DEFAULT_INITIAL_CREDITS);
      this.history.set(sessionId, [
        {
          id: `tx-${Date.now()}-init`,
          sessionId,
          type: 'grant',
          amount: DEFAULT_INITIAL_CREDITS,
          reason: 'Initial trial credits',
          createdAt: new Date().toISOString(),
        },
      ]);
    }
  }

  getAccount(sessionId: string): CreditAccountState {
    this.ensureAccount(sessionId);
    return {
      sessionId,
      creditsAvailable: this.balances.get(sessionId) ?? 0,
      costPerEdit: EDIT_COST_CREDITS,
      transactions: [...(this.history.get(sessionId) ?? [])].slice(-12),
    };
  }

  chargeForEdit(
    sessionId: string,
    cost = EDIT_COST_CREDITS,
    reason = 'Image text replacement'
  ): { ok: true; balance: number } | { ok: false; balance: number; error: string } {
    this.ensureAccount(sessionId);
    const current = this.balances.get(sessionId) ?? 0;
    if (current < cost) {
      return {
        ok: false,
        balance: current,
        error: `Insufficient credits (${current} available, ${cost} required per edit).`,
      };
    }

    const next = current - cost;
    this.balances.set(sessionId, next);
    const list = this.history.get(sessionId) ?? [];
    list.push({
      id: `tx-${Date.now()}-debit`,
      sessionId,
      type: 'debit',
      amount: -cost,
      reason,
      createdAt: new Date().toISOString(),
    });
    this.history.set(sessionId, list);
    return { ok: true, balance: next };
  }

  refundForEdit(
    sessionId: string,
    cost = EDIT_COST_CREDITS,
    reason = 'Automatic refund after OCR verification mismatch'
  ): number {
    this.ensureAccount(sessionId);
    const current = this.balances.get(sessionId) ?? 0;
    const next = current + cost;
    this.balances.set(sessionId, next);
    const list = this.history.get(sessionId) ?? [];
    list.push({
      id: `tx-${Date.now()}-refund`,
      sessionId,
      type: 'refund',
      amount: cost,
      reason,
      createdAt: new Date().toISOString(),
    });
    this.history.set(sessionId, list);
    return next;
  }

  resetCredits(sessionId: string, amount = DEFAULT_INITIAL_CREDITS): number {
    this.balances.set(sessionId, amount);
    const list = this.history.get(sessionId) ?? [];
    list.push({
      id: `tx-${Date.now()}-reset`,
      sessionId,
      type: 'grant',
      amount,
      reason: 'Demo credit balance reset',
      createdAt: new Date().toISOString(),
    });
    this.history.set(sessionId, list);
    return amount;
  }
}

export const sharedCreditLedger = new CreditLedger();
