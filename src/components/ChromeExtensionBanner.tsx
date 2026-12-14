import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

export const ChromeExtensionBanner: React.FC = () => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = email.trim();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(trimmed)) {
      setError('Enter a valid email address to join the waitlist.');
      return;
    }

    setError(null);
    setSubmittedEmail(trimmed);
    setEmail('');
  };

  return (
    <section
      aria-label="Chrome extension announcement"
      className="py-12 px-4 sm:px-6 border-t border-[#E6E6DF] bg-white"
    >
      <div className="max-w-5xl mx-auto rounded-2xl border border-[#E4E4DC] bg-[#F7F7F4] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="max-w-xl">
          <p className="text-xs font-medium text-[#4D7529]">Browser workflow</p>
          <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold tracking-tight text-[#1B1C19]">
            Chrome extension coming soon
          </h2>
          <p className="mt-1.5 text-sm text-[#5E6059]">
            Right-click any marketing asset or menu image on the web to send it straight into the TextSwap editor.
          </p>
        </div>

        <div className="w-full lg:w-auto lg:min-w-[360px]">
          {submittedEmail ? (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-lg border border-[#C3DBA0] bg-[#F1F6E9] px-4 py-3 text-sm text-[#2D4418]"
            >
              <CheckCircle2 className="w-4 h-4 text-[#4D7529] shrink-0" aria-hidden="true" />
              <span>
                You are on the list ({submittedEmail}). We will email when the extension launches.
              </span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="flex flex-col sm:flex-row gap-2.5">
              <label htmlFor="chrome-waitlist-email" className="sr-only">
                Email address for Chrome extension updates
              </label>
              <input
                id="chrome-waitlist-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="you@company.com"
                className="flex-1 min-w-0 px-3.5 py-2.5 text-sm bg-white border border-[#D4D4CC] rounded-lg text-[#1B1C19] placeholder:text-[#9A9C93] focus:border-[#557C2B] focus:outline-none min-h-[44px]"
              />
              <button
                type="submit"
                className="px-4 py-2.5 text-sm font-medium text-white bg-[#1B1C19] rounded-lg hover:bg-[#30322C] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
              >
                Notify me
              </button>
            </form>
          )}
          {error && (
            <p role="alert" className="mt-2 text-xs text-red-700">
              {error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
};
