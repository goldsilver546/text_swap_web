import React from 'react';
import type { AuthUser } from '../types/textswap.ts';

interface NavbarProps {
  creditsAvailable: number;
  user: AuthUser | null;
  onStartEditingClick: () => void;
  onOpenAccountModal: (tab: 'account' | 'billing') => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  creditsAvailable,
  user,
  onStartEditingClick,
  onOpenAccountModal,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-[#F7F7F4]/95 backdrop-blur-sm border-b border-[#E6E6DF]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        <a
          href="#top"
          className="inline-flex items-center gap-2.5 font-display text-[17px] font-bold tracking-tight text-[#1B1C19] whitespace-nowrap shrink-0"
        >
          <span
            aria-hidden="true"
            className="w-6 h-6 rounded-md border border-[#D4D4CC] bg-white flex items-center justify-center font-serif text-xs font-semibold text-[#1B1C19]"
          >
            T
          </span>
          <span>TextSwap</span>
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5E6059]"
        >
          <a
            href="#examples"
            className="hover:text-[#1B1C19] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Examples
          </a>
          <a
            href="#how-it-works"
            className="hover:text-[#1B1C19] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            How it works
          </a>
          <a
            href="#pricing"
            className="hover:text-[#1B1C19] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Pricing
          </a>
          <a
            href="#faq"
            className="hover:text-[#1B1C19] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            FAQ
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onOpenAccountModal('billing')}
            className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-md bg-[#E3F0CE] text-xs font-mono font-medium text-[#2D4418] tabular-nums whitespace-nowrap hover:bg-[#D7E9BB] transition-colors cursor-pointer"
          >
            {creditsAvailable} credits
          </button>

          <button
            type="button"
            onClick={() => onOpenAccountModal('account')}
            className="px-3 py-1.5 text-sm font-medium text-[#5E6059] hover:text-[#1B1C19] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {user ? user.name : 'Sign in'}
          </button>

          <button
            type="button"
            onClick={onStartEditingClick}
            className="px-4 py-2 text-sm font-medium text-white bg-[#1B1C19] rounded-lg hover:bg-[#30322C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Upload image
          </button>
        </div>
      </div>
    </header>
  );
};
