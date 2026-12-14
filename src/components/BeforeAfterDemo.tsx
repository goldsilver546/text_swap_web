import React, { useEffect, useRef, useState } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { DEMO_PRESETS } from '../data/landingContent';
import type { SamplePresetId } from '../types/textswap';
import { renderPosterPair } from '../utils/samplePosters';

interface RenderedPair {
  beforeUrl: string;
  afterUrl: string;
}

export const BeforeAfterDemo: React.FC = () => {
  const [activePresetId, setActivePresetId] = useState<SamplePresetId>('cafe-menu');
  const [splitPercent, setSplitPercent] = useState(52);
  const [renderedPairs, setRenderedPairs] = useState<Partial<Record<SamplePresetId, RenderedPair>>>({});
  const [loadError, setLoadError] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  const activePreset =
    DEMO_PRESETS.find((preset) => preset.id === activePresetId) ?? DEMO_PRESETS[0];

  useEffect(() => {
    let cancelled = false;
    if (renderedPairs[activePresetId]) return;

    setLoadError(false);
    renderPosterPair(activePresetId)
      .then((pair) => {
        if (!cancelled) {
          setRenderedPairs((prev) => ({
            ...prev,
            [activePresetId]: { beforeUrl: pair.beforeUrl, afterUrl: pair.afterUrl },
          }));
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [activePresetId, renderedPairs]);

  const updateSplitFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    const clamped = Math.min(96, Math.max(4, raw));
    setSplitPercent(Math.round(clamped * 10) / 10);
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateSplitFromClientX(event.clientX);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    updateSplitFromClientX(event.clientX);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleSliderKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setSplitPercent((prev) => Math.max(4, prev - 5));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setSplitPercent((prev) => Math.min(96, prev + 5));
    }
  };

  const activePair = renderedPairs[activePresetId];

  return (
    <section id="examples" className="py-16 sm:py-24 px-4 sm:px-6 border-t border-[#E6E6DF] bg-white">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1B1C19]">
              Before and after
            </h2>
            <p className="mt-2 text-base text-[#5E6059] max-w-xl">
              Drag the divider to compare the original photo against the edited result. Background texture, lighting, and surface grain stay untouched.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Sample comparison examples"
            className="inline-flex items-center gap-1 p-1 bg-[#EEEEE9] rounded-lg self-start md:self-auto"
          >
            {DEMO_PRESETS.map((preset) => {
              const isSelected = preset.id === activePresetId;
              return (
                <button
                  key={preset.id}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  onClick={() => setActivePresetId(preset.id)}
                  className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-white text-[#1B1C19] shadow-2xs'
                      : 'text-[#6B6D66] hover:text-[#1B1C19]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-8">
            <div
              ref={containerRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className="relative w-full aspect-[4/3] rounded-2xl border border-[#E4E4DC] bg-[#EEEEE9] overflow-hidden select-none touch-none cursor-ew-resize"
            >
              {activePair ? (
                <>
                  <img
                    src={activePair.afterUrl}
                    alt={`${activePreset.label} after editing with TextSwap`}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="absolute inset-0 w-full h-full object-cover"
                  />

                  <div
                    className="absolute inset-0 overflow-hidden"
                    style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                  >
                    <img
                      src={activePair.beforeUrl}
                      alt={`${activePreset.label} original before editing`}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="pointer-events-none absolute top-3.5 left-3.5 bg-[#1B1C19]/80 text-white text-xs font-medium px-2.5 py-1 rounded-md">
                    Original
                  </div>
                  <div className="pointer-events-none absolute top-3.5 right-3.5 bg-[#E3F0CE] text-[#1B1C19] border border-[#C3DBA0] text-xs font-medium px-2.5 py-1 rounded-md">
                    TextSwap edit
                  </div>

                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Before and after comparison slider"
                    aria-valuemin={4}
                    aria-valuemax={96}
                    aria-valuenow={Math.round(splitPercent)}
                    onKeyDown={handleSliderKeyDown}
                    style={{ left: `${splitPercent}%` }}
                    className="absolute inset-y-0 -translate-x-1/2 w-0.5 bg-white shadow-[0_0_0_1px_rgba(27,28,25,0.18)]"
                  >
                    <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white border border-[#DCDCD3] shadow-md flex items-center justify-center text-[#1B1C19]">
                      <MoveHorizontal className="w-4 h-4" aria-hidden="true" />
                    </div>
                  </div>
                </>
              ) : loadError ? (
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-sm text-[#5E6059]">
                  <p className="font-medium text-[#1B1C19]">{activePreset.label}</p>
                  <p className="mt-1">Preview unavailable in this browser session.</p>
                </div>
              ) : (
                <div className="w-full h-full flex items-center justify-center text-sm text-[#74766E]">
                  Rendering comparison...
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-6">
            <div>
              <p className="text-xs font-medium text-[#74766E]">{activePreset.category}</p>
              <h3 className="mt-1 font-display text-xl font-semibold text-[#1B1C19]">
                {activePreset.label}
              </h3>
            </div>

            <dl className="space-y-4 border-t border-[#E6E6DF] pt-4 text-sm">
              <div>
                <dt className="text-xs text-[#74766E]">Matched typography</dt>
                <dd className="mt-1 font-medium text-[#1B1C19]">{activePreset.detectedFont}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#74766E]">Original text</dt>
                <dd className="mt-1 font-mono text-xs text-[#5E6059]">{activePreset.beforeSummary}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#74766E]">Replaced text</dt>
                <dd className="mt-1 font-mono text-xs text-[#4D7529] font-medium">
                  {activePreset.afterSummary}
                </dd>
              </div>
            </dl>

            <div className="pt-2 border-t border-[#E6E6DF]">
              <p className="text-xs text-[#74766E] leading-relaxed">
                Notice how paper fibers, stone grain, and ambient lighting around every swapped character stay identical to the original capture.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
