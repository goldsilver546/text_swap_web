import React, { useState } from 'react';
import { Bug, Coins, RefreshCw, ShieldAlert, X } from 'lucide-react';
import type {
  AuditLogItem,
  AuthUser,
  EnvClientConfig,
} from '../types/textswap.ts';

interface DevToolsDrawerProps {
  envConfig: EnvClientConfig;
  currentUser: AuthUser | null;
  authToken: string | null;
  seedAccounts: AuthUser[];
  onSwitchSeedAccount: (email: string) => Promise<void>;
  onCreditsGranted: (targetEmail: string, nextCredits: number) => void;
}

export const DevToolsDrawer: React.FC<DevToolsDrawerProps> = ({
  envConfig,
  currentUser,
  authToken,
  seedAccounts,
  onSwitchSeedAccount,
  onCreditsGranted,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [targetEmail, setTargetEmail] = useState('zero@textswap.test');
  const [grantAmount, setGrantAmount] = useState(100);
  const [grantStatus, setGrantStatus] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  if (!envConfig.devToolsEnabled) {
    return null;
  }

  const isPrivileged =
    currentUser?.role === 'tester' || currentUser?.role === 'admin';

  const handleGrantCredits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setGrantStatus(null);
    try {
      const res = await fetch('/api/dev/grant-credits', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          targetEmail,
          amount: Number(grantAmount),
          reason: 'Dev tester toolbar grant',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Grant failed');
      }
      setGrantStatus(
        `Granted +${data.creditsGranted} credits to ${data.targetEmail} (new balance: ${data.creditsAvailable}).`
      );
      onCreditsGranted(data.targetEmail, data.creditsAvailable);
    } catch (err) {
      setGrantStatus(err instanceof Error ? err.message : 'Grant failed.');
    }
  };

  const fetchAuditLogs = async () => {
    if (!authToken || !isPrivileged) return;
    setIsLoadingLogs(true);
    try {
      const res = await fetch('/api/dev/audit-logs', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAuditLogs(data.logs ?? []);
      }
    } finally {
      setIsLoadingLogs(false);
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-40">
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#D4D4CC] bg-white shadow-md text-xs font-mono text-[#1B1C19] hover:bg-[#F7F7F4] cursor-pointer"
        >
          <Bug className="w-3.5 h-3.5 text-[#4D7529]" aria-hidden="true" />
          <span>Dev Tools · {envConfig.appEnv}</span>
        </button>
      ) : (
        <div className="w-[340px] sm:w-[390px] max-h-[80vh] overflow-y-auto rounded-2xl border border-[#D4D4CC] bg-white shadow-2xl p-4 text-xs">
          <div className="flex items-center justify-between pb-3 border-b border-[#E6E6DF]">
            <div>
              <p className="font-display text-sm font-bold text-[#1B1C19]">
                Dev &amp; QA Tools
              </p>
              <p className="font-mono text-[11px] text-[#6B6D66]">
                env: {envConfig.appEnv} · gateway: {envConfig.paymentMode}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close dev tools"
              className="p-1 rounded hover:bg-[#EEEEE9] text-[#6B6D66] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3">
            <p className="font-semibold text-[#1B1C19] mb-2">
              Seeded test accounts
            </p>
            <div className="space-y-1.5">
              {seedAccounts.map((acc) => {
                const active = currentUser?.email === acc.email;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => void onSwitchSeedAccount(acc.email)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg border text-left cursor-pointer transition-colors ${
                      active
                        ? 'border-[#4D7529] bg-[#F1F6E9]'
                        : 'border-[#E4E4DC] bg-[#FBFBFA] hover:bg-[#EEEEE9]'
                    }`}
                  >
                    <div>
                      <span className="font-medium text-[#1B1C19] block">
                        {acc.email}
                      </span>
                      <span className="text-[11px] text-[#6B6D66]">
                        role: {acc.role}
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-[#1B1C19] tabular-nums">
                      {acc.credits} cr
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-[#E6E6DF]">
            <p className="font-semibold text-[#1B1C19] flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-[#4D7529]" aria-hidden="true" />
              Grant credits (tester/admin only)
            </p>
            {isPrivileged ? (
              <form onSubmit={handleGrantCredits} className="mt-2 space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="email"
                    value={targetEmail}
                    onChange={(e) => setTargetEmail(e.target.value)}
                    placeholder="user@email"
                    className="col-span-2 rounded border border-[#DCDCD3] px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={grantAmount}
                    onChange={(e) => setGrantAmount(Number(e.target.value))}
                    className="rounded border border-[#DCDCD3] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-1.5 rounded bg-[#1B1C19] text-white font-medium hover:bg-[#30322C] cursor-pointer"
                >
                  Grant credits
                </button>
                {grantStatus && (
                  <p className="text-[11px] text-[#4D7529]">{grantStatus}</p>
                )}
              </form>
            ) : (
              <p className="mt-1.5 text-[11px] text-[#7A7C73]">
                Switch to <span className="font-mono">tester@textswap.test</span> above to unlock credit grants and audit logs.
              </p>
            )}
          </div>

          {isPrivileged && (
            <div className="mt-4 pt-3 border-t border-[#E6E6DF]">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-[#1B1C19] flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  Safety &amp; edit audit logs
                </p>
                <button
                  type="button"
                  onClick={() => void fetchAuditLogs()}
                  className="inline-flex items-center gap-1 text-[11px] text-[#4D7529] hover:underline cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  {isLoadingLogs ? 'Loading...' : 'Refresh'}
                </button>
              </div>
              {auditLogs.length > 0 && (
                <div className="mt-2 space-y-1 max-h-36 overflow-y-auto">
                  {auditLogs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded border border-[#EBEBE5] bg-[#FBFBFA] p-2 text-[11px]"
                    >
                      <div className="flex items-center justify-between font-mono">
                        <span>{log.action}</span>
                        <span
                          className={
                            log.outcome === 'blocked'
                              ? 'text-red-700 font-semibold'
                              : 'text-[#4D7529]'
                          }
                        >
                          {log.outcome}
                        </span>
                      </div>
                      <p className="text-[#6B6D66] mt-0.5 truncate">
                        hash:{log.imageHash} · {log.documentClass}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
