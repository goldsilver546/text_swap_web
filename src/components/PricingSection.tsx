import React from 'react';
import { Check } from 'lucide-react';
import { PRICING_PLANS } from '../data/landingContent.ts';

interface PricingSectionProps {
  onTryFreeClick: () => void;
  onSelectCreditPack: (packId: string) => void;
}

export const PricingSection: React.FC<PricingSectionProps> = ({
  onTryFreeClick,
  onSelectCreditPack,
}) => {
  return (
    <section
      id="pricing"
      className="py-16 sm:py-24 px-4 sm:px-6 border-t border-[#E6E6DF] bg-white"
    >
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1B1C19]">
              Simple credit pricing
            </h2>
            <p className="mt-2 text-base text-[#5E6059] max-w-xl">
              Pay once per credit pack with zero automatic subscriptions. Every failed OCR check triggers an automatic credit refund.
            </p>
          </div>
          <p className="text-xs font-mono text-[#74766E] tabular-nums whitespace-nowrap">
            20 credits standard · 40 credits 4K
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
          {PRICING_PLANS.map((plan) => {
            const isHighlighted = Boolean(plan.highlighted);

            return (
              <div
                key={plan.id}
                className={`rounded-2xl border p-6 flex flex-col justify-between transition-colors ${
                  isHighlighted
                    ? 'border-[#1B1C19] bg-[#F7F7F4]'
                    : 'border-[#E4E4DC] bg-white'
                }`}
              >
                <div>
                  <p className="text-xs font-medium text-[#74766E]">
                    {plan.audience}
                  </p>
                  <h3 className="mt-1 font-display text-xl font-semibold text-[#1B1C19]">
                    {plan.name}
                  </h3>

                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="font-display text-3xl font-bold tracking-tight text-[#1B1C19] tabular-nums">
                      {plan.priceLabel}
                    </span>
                    <span className="text-xs text-[#74766E]">
                      {plan.billingNote}
                    </span>
                  </div>

                  <p className="mt-3 pt-3 border-t border-[#E6E6DF] text-xs font-mono font-medium text-[#4D7529] tabular-nums">
                    {plan.creditsLabel}
                  </p>

                  <ul className="mt-5 space-y-2.5 text-sm text-[#5E6059]">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <Check
                          className="w-4 h-4 text-[#1B1C19] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-7">
                  {plan.id === 'free' ? (
                    <button
                      type="button"
                      onClick={onTryFreeClick}
                      className="w-full px-4 py-2.5 text-sm font-medium text-[#1B1C19] bg-white border border-[#D4D4CC] rounded-lg hover:bg-[#EEEEE9] transition-colors whitespace-nowrap cursor-pointer min-h-[44px]"
                    >
                      Try 1 free edit
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectCreditPack(plan.id)}
                      className={`w-full px-4 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer min-h-[44px] ${
                        isHighlighted
                          ? 'bg-[#1B1C19] text-white hover:bg-[#30322C]'
                          : 'bg-white text-[#1B1C19] border border-[#D4D4CC] hover:bg-[#EEEEE9]'
                      }`}
                    >
                      Choose {plan.name}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
