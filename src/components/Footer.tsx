import React from 'react';
import type { InfoModalTopic } from '../types/textswap';

interface FooterProps {
  onOpenTopic: (topic: InfoModalTopic) => void;
}

export const Footer: React.FC<FooterProps> = ({ onOpenTopic }) => {
  return (
    <footer className="border-t border-[#E6E6DF] bg-[#F7F7F4] py-10 px-4 sm:px-6">
      <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div>
          <span className="font-display text-base font-bold tracking-tight text-[#1B1C19]">
            TextSwap
          </span>
          <p className="mt-1 text-xs text-[#74766E]">
            For your own menus, posters, flyers, ads, and marketing materials. © {new Date().getFullYear()} TextSwap.
          </p>
        </div>

        <nav aria-label="Legal and support links" className="flex flex-wrap items-center gap-6 text-sm text-[#5E6059]">
          <button
            type="button"
            onClick={() => onOpenTopic('privacy')}
            className="hover:text-[#1B1C19] hover:underline underline-offset-4 transition-colors whitespace-nowrap cursor-pointer"
          >
            Privacy
          </button>
          <button
            type="button"
            onClick={() => onOpenTopic('terms')}
            className="hover:text-[#1B1C19] hover:underline underline-offset-4 transition-colors whitespace-nowrap cursor-pointer"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={() => onOpenTopic('refunds')}
            className="hover:text-[#1B1C19] hover:underline underline-offset-4 transition-colors whitespace-nowrap cursor-pointer"
          >
            Refunds
          </button>
          <button
            type="button"
            onClick={() => onOpenTopic('contact')}
            className="hover:text-[#1B1C19] hover:underline underline-offset-4 transition-colors whitespace-nowrap cursor-pointer"
          >
            Contact
          </button>
        </nav>
      </div>
    </footer>
  );
};
