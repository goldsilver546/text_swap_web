import React, { useEffect, useState } from 'react';
import { Check, CreditCard, Loader2, LogOut, ShieldCheck, User, X } from 'lucide-react';
import type {
  AuthUser,
  EnvClientConfig,
  PaymentRecordClient,
} from '../types/textswap.ts';

interface AuthBillingModalProps {
  isOpen: boolean;
  initialTab?: 'account' | 'billing';
  initialPackId?: string | null;
  user: AuthUser | null;
  authToken: string | null;
  creditsAvailable: number;
  envConfig: EnvClientConfig;
  onClose: () => void;
  onAuthSuccess: (payload: {
    user: AuthUser;
    token: string;
    creditsAvailable: number;
  }) => void;
  onLogout: () => void;
  onCreditsUpdated: (credits: number) => void;
}

const CREDIT_PACK_OPTIONS = [
  {
    id: 'starter-pack',
    name: 'Starter Pack',
    credits: 100,
    priceLabel: '$9',
    note: '5 standard edits · 10 MB uploads · Never expires',
  },
  {
    id: 'studio-pack',
    name: 'Studio Pack',
    credits: 500,
    priceLabel: '$35',
    note: '25 standard edits · 4K exports · Never expires',
  },
];

export const AuthBillingModal: React.FC<AuthBillingModalProps> = ({
  isOpen,
  initialTab = 'account',
  initialPackId = null,
  user,
  authToken,
  creditsAvailable,
  envConfig,
  onClose,
  onAuthSuccess,
  onLogout,
  onCreditsUpdated,
}) => {
  const [tab, setTab] = useState<'account' | 'billing'>(initialTab);
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedPackId, setSelectedPackId] = useState<string>(
    initialPackId ?? 'starter-pack'
  );
  const [pendingPayment, setPendingPayment] = useState<PaymentRecordClient | null>(
    null
  );
  const [payments, setPayments] = useState<PaymentRecordClient[]>([]);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      if (initialPackId) setSelectedPackId(initialPackId);
      setErrorMessage(null);
      setStatusMessage(null);
    }
  }, [isOpen, initialTab, initialPackId]);

  useEffect(() => {
    if (!isOpen || !authToken) {
      setPayments([]);
      return;
    }
    fetch('/api/payments', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.payments) {
          setPayments(data.payments);
        }
      })
      .catch(() => undefined);
  }, [isOpen, authToken]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setIsSubmitting(true);

    try {
      const endpoint =
        authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          authMode === 'register'
            ? { email, password, name }
            : { email, password }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed.');
      }

      onAuthSuccess({
        user: data.user,
        token: data.token,
        creditsAvailable: data.creditsAvailable,
      });
      setStatusMessage(
        data.message || `Signed in as ${data.user.email}.`
      );
      setPassword('');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Authentication failed.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateCheckout = async (packId: string) => {
    if (!authToken) {
      setTab('account');
      setErrorMessage('Sign up or sign in first to buy a credit pack.');
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ packId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Checkout failed.');
      }
      setPendingPayment(data.payment);
      setPayments((prev) => [data.payment, ...prev]);
      setStatusMessage(
        envConfig.paymentMode === 'sandbox'
          ? 'Sandbox checkout created. Complete the test payment below to trigger the signed webhook.'
          : 'Checkout initialized.'
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Checkout failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSandboxComplete = async (status: 'paid' | 'failed') => {
    if (!pendingPayment || !authToken) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/payments/sandbox-complete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          providerPaymentId: pendingPayment.providerPaymentId,
          status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Sandbox webhook trigger failed.');
      }

      onCreditsUpdated(data.creditsAvailable);
      setPendingPayment(null);
      setPayments((prev) =>
        prev.map((p) =>
          p.providerPaymentId === data.payment.providerPaymentId
            ? data.payment
            : p
        )
      );
      setStatusMessage(
        status === 'paid'
          ? `Sandbox payment verified via webhook. ${data.payment.creditsGranted} credits added.`
          : 'Sandbox payment marked as failed. Zero credits granted.'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Sandbox payment failed.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-billing-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1B1C19]/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-2xl border border-[#E4E4DC] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E6E6DF]">
          <div>
            <h2
              id="auth-billing-title"
              className="font-display text-xl font-bold text-[#1B1C19]"
            >
              {tab === 'account' ? 'Your TextSwap account' : 'One-time credit packs'}
            </h2>
            <p className="mt-1 text-xs text-[#6B6D66] font-mono tabular-nums">
              {creditsAvailable} credits available · {envConfig.paymentMode} billing
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="p-1.5 rounded-md text-[#6B6D66] hover:text-[#1B1C19] hover:bg-[#EEEEE9] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-1 p-1 bg-[#EEEEE9] rounded-lg">
          <button
            type="button"
            onClick={() => setTab('account')}
            className={`py-1.5 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'account'
                ? 'bg-white text-[#1B1C19] shadow-2xs'
                : 'text-[#6B6D66] hover:text-[#1B1C19]'
            }`}
          >
            <User className="w-3.5 h-3.5" aria-hidden="true" />
            Account
          </button>
          <button
            type="button"
            onClick={() => setTab('billing')}
            className={`py-1.5 text-xs font-medium rounded-md flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'billing'
                ? 'bg-white text-[#1B1C19] shadow-2xs'
                : 'text-[#6B6D66] hover:text-[#1B1C19]'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
            Buy credits
          </button>
        </div>

        {errorMessage && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {errorMessage}
          </div>
        )}

        {statusMessage && (
          <div className="mt-4 rounded-lg border border-[#C3DBA0] bg-[#F1F6E9] px-3.5 py-2.5 text-xs text-[#2D4418]">
            {statusMessage}
          </div>
        )}

        {tab === 'account' ? (
          user ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-[#E4E4DC] bg-[#F7F7F4] p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-semibold text-[#1B1C19]">
                      {user.name}
                    </p>
                    <p className="text-xs text-[#6B6D66]">{user.email}</p>
                  </div>
                  <span className="text-[11px] font-mono uppercase tracking-wide text-[#4D7529]">
                    {user.role}
                  </span>
                </div>
                <div className="mt-3 pt-3 border-t border-[#E6E6DF] flex items-center justify-between text-xs">
                  <span className="text-[#5E6059]">Current balance</span>
                  <span className="font-mono font-semibold text-[#1B1C19] tabular-nums">
                    {creditsAvailable} credits
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setTab('billing')}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1B1C19] rounded-lg hover:bg-[#30322C] cursor-pointer"
                >
                  Top up credits
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#5E6059] border border-[#D4D4CC] rounded-lg hover:bg-[#EEEEE9] cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#4D7529]">
                  {authMode === 'register'
                    ? 'Sign up for 1 free edit (20 credits) — no card required'
                    : 'Sign in to access saved edits and credits'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setAuthMode((prev) =>
                      prev === 'register' ? 'login' : 'register'
                    )
                  }
                  className="text-xs font-medium text-[#1B1C19] underline underline-offset-4 cursor-pointer"
                >
                  {authMode === 'register' ? 'Sign in instead' : 'Create account'}
                </button>
              </div>

              {authMode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-[#3A3C36]">
                    Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="mt-1 w-full rounded-lg border border-[#DCDCD3] px-3 py-2 text-sm text-[#1B1C19] focus:border-[#557C2B] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#3A3C36]">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@studio.com"
                  className="mt-1 w-full rounded-lg border border-[#DCDCD3] px-3 py-2 text-sm text-[#1B1C19] focus:border-[#557C2B] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#3A3C36]">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="mt-1 w-full rounded-lg border border-[#DCDCD3] px-3 py-2 text-sm text-[#1B1C19] focus:border-[#557C2B] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 text-sm font-medium text-white bg-[#1B1C19] rounded-lg hover:bg-[#30322C] cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {isSubmitting && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                )}
                {authMode === 'register'
                  ? 'Create free account (20 credits)'
                  : 'Sign in'}
              </button>
            </form>
          )
        ) : (
          <div className="mt-5 space-y-4">
            <div className="space-y-2.5">
              {CREDIT_PACK_OPTIONS.map((pack) => {
                const isSelected = selectedPackId === pack.id;
                return (
                  <div
                    key={pack.id}
                    onClick={() => setSelectedPackId(pack.id)}
                    className={`rounded-xl border p-4 cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-[#1B1C19] bg-[#F7F7F4]'
                        : 'border-[#E4E4DC] bg-white hover:bg-[#FBFBFA]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-semibold text-[#1B1C19]">
                          {pack.name} · {pack.credits} credits
                        </p>
                        <p className="text-xs text-[#6B6D66] mt-0.5">{pack.note}</p>
                      </div>
                      <span className="font-display text-lg font-bold text-[#1B1C19] tabular-nums">
                        {pack.priceLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleCreateCheckout(selectedPackId)}
              className="w-full py-2.5 text-sm font-medium text-white bg-[#1B1C19] rounded-lg hover:bg-[#30322C] cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {isSubmitting && (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              )}
              Pay once — no subscription
            </button>

            {pendingPayment && envConfig.paymentMode === 'sandbox' && (
              <div className="rounded-xl border border-[#C3DBA0] bg-[#F1F6E9] p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#2D4418]">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  Sandbox payment ready ({pendingPayment.providerPaymentId})
                </div>
                <p className="text-xs text-[#3D4B2B]">
                  Mode: <strong>sandbox</strong> ({envConfig.appEnv}). Complete payment to send an HMAC-signed webhook.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleSandboxComplete('paid')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#4D7529] rounded-md hover:bg-[#3D5F1F] cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Approve sandbox payment
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleSandboxComplete('failed')}
                    className="px-3 py-1.5 text-xs font-medium text-[#5E6059] bg-white border border-[#D4D4CC] rounded-md hover:bg-[#EEEEE9] cursor-pointer"
                  >
                    Simulate failure
                  </button>
                </div>
              </div>
            )}

            {payments.length > 0 && (
              <div className="pt-3 border-t border-[#E6E6DF]">
                <h3 className="text-xs font-semibold text-[#1B1C19] uppercase tracking-wider">
                  Recent transactions
                </h3>
                <div className="mt-2 space-y-1.5 max-h-36 overflow-y-auto">
                  {payments.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-[#F0F0EA] last:border-b-0"
                    >
                      <span className="text-[#3A3C36]">
                        {p.packName} (+{p.creditsGranted} cr)
                      </span>
                      <span className="font-mono text-[11px] text-[#6B6D66]">
                        {p.status} · {p.mode}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
