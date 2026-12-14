import React from 'react';
import { HOW_IT_WORKS_STEPS } from '../data/landingContent';

const StepDiagram: React.FC<{ step: string }> = ({ step }) => {
  if (step === '01') {
    return (
      <div
        aria-hidden="true"
        className="h-28 rounded-xl border border-[#E4E4DC] bg-[#EEEEE9] p-4 flex items-center justify-center"
      >
        <div className="w-full max-w-[180px] rounded-lg border border-dashed border-[#C7C8BE] bg-white px-3 py-3 text-center">
          <div className="text-[11px] font-mono text-[#5E6059]">poster-v2.png</div>
          <div className="mt-1.5 h-1.5 w-20 mx-auto rounded-full bg-[#8BB356]" />
        </div>
      </div>
    );
  }

  if (step === '02') {
    return (
      <div
        aria-hidden="true"
        className="h-28 rounded-xl border border-[#E4E4DC] bg-[#EEEEE9] p-4 flex items-center justify-center"
      >
        <div className="relative px-4 py-2 border-2 border-[#6E9440] bg-white rounded-md">
          <span className="font-display text-sm font-bold tracking-tight text-[#1B1C19]">
            AUTUMN SALE
          </span>
          <span className="absolute -top-1 -left-1 w-2 h-2 bg-white border border-[#6E9440]" />
          <span className="absolute -top-1 -right-1 w-2 h-2 bg-white border border-[#6E9440]" />
          <span className="absolute -bottom-1 -left-1 w-2 h-2 bg-white border border-[#6E9440]" />
          <span className="absolute -bottom-1 -right-1 w-2 h-2 bg-white border border-[#6E9440]" />
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="h-28 rounded-xl border border-[#E4E4DC] bg-[#EEEEE9] p-4 flex items-center justify-center"
    >
      <div className="flex items-center gap-3">
        <div className="px-3 py-2 rounded-md bg-[#E3F0CE] border border-[#C3DBA0] font-display text-sm font-bold text-[#1B1C19]">
          WINTER SALE
        </div>
        <span className="text-xs font-mono text-[#5E6059]">PNG · 4K</span>
      </div>
    </div>
  );
};

export const HowItWorks: React.FC = () => {
  return (
    <section id="how-it-works" className="py-16 sm:py-24 px-4 sm:px-6 border-t border-[#E6E6DF]">
      <div className="max-w-5xl mx-auto">
        <div className="max-w-2xl">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1B1C19]">
            How it works
          </h2>
          <p className="mt-2 text-base text-[#5E6059]">
            Three focused steps from upload to print-ready asset—no layers, masks, or font hunting.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8">
          {HOW_IT_WORKS_STEPS.map((item) => (
            <article key={item.step} className="flex flex-col">
              <StepDiagram step={item.step} />
              <div className="mt-5">
                <p className="font-mono text-xs font-medium text-[#557C2B] tabular-nums">
                  {item.step}
                </p>
                <h3 className="mt-1 font-display text-lg font-semibold text-[#1B1C19]">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm text-[#5E6059] leading-relaxed">
                  {item.description}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
};
