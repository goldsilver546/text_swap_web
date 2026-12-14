import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import {
  BUNDLED_FONT_CATALOG,
  FONT_STYLE_PRESETS,
  formatFontStyleLabel,
  resolveClosestStylePreset,
} from '../lib/fontCatalog.ts';
import type { EditorSelection } from '../types/textswap.ts';

interface SelectionCardProps {
  index: number;
  selection: EditorSelection;
  isActive: boolean;
  onActivate: () => void;
  onDelete: () => void;
  onChangeReplacement: (text: string) => void;
  onChangeCoord: (
    field: 'leftPct' | 'topPct' | 'widthPct' | 'heightPct',
    value: number
  ) => void;
  onOverrideFont: (fontFamily: string) => void;
  onOverrideStyle: (weight: number, italic: boolean) => void;
  onOverrideTextColor: (hex: string) => void;
  onAnalyzeSingle: () => void;
  isAnalyzing: boolean;
}

export const SelectionCard: React.FC<SelectionCardProps> = ({
  index,
  selection,
  isActive,
  onActivate,
  onDelete,
  onChangeReplacement,
  onChangeCoord,
  onOverrideFont,
  onOverrideStyle,
  onOverrideTextColor,
  onAnalyzeSingle,
  isAnalyzing,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showPrecise, setShowPrecise] = useState(isActive);

  useEffect(() => {
    if (isActive) setShowPrecise(true);
  }, [isActive]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(64, el.scrollHeight)}px`;
  }, [selection.replacementText, selection.originalText]);

  const handleNumericInput = (
    field: 'leftPct' | 'topPct' | 'widthPct' | 'heightPct',
    raw: string
  ) => {
    const num = Number.parseFloat(raw);
    if (Number.isNaN(num)) return;
    const clamped =
      field === 'widthPct' || field === 'heightPct'
        ? Math.min(100, Math.max(1, num))
        : Math.min(99, Math.max(0, num));
    onChangeCoord(field, Math.round(clamped * 10) / 10);
  };

  const analysis = selection.analysis;
  const topCandidate = analysis?.fontCandidates[0];
  const activeFont =
    selection.overrideFontFamily || analysis?.matchedFontFamily || 'DM Sans';
  const activeWeight = selection.overrideWeight ?? analysis?.weight ?? 400;
  const activeItalic = selection.overrideItalic ?? analysis?.italic ?? false;
  const activeColor =
    selection.overrideTextColorHex || analysis?.textColorHex || '#1B1C19';
  const activeBgColor = analysis?.backgroundColorHex || '#F7F7F4';
  const activeStylePreset = resolveClosestStylePreset(activeWeight, activeItalic);
  const isBusyAnalyzing = Boolean(selection.isAnalyzingFont || isAnalyzing);

  return (
    <div
      onClick={onActivate}
      className={`rounded-xl border p-3.5 transition-colors ${
        isActive
          ? 'border-[#557C2B] bg-[#FBFDF8]'
          : 'border-[#E4E4DC] bg-[#FBFBFA] hover:border-[#CBCBC2]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`w-5 h-5 rounded text-[11px] font-mono font-semibold flex items-center justify-center tabular-nums ${
              isActive
                ? 'bg-[#4D7529] text-white'
                : 'bg-[#1B1C19] text-white'
            }`}
          >
            {index + 1}
          </span>
          <h3 className="font-display text-sm font-semibold text-[#1B1C19]">
            Selection {index + 1}
          </h3>
          {(selection.isOcrLoading || selection.isAnalyzingFont) && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[#4D7529]">
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
              Detecting font &amp; color...
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          aria-label={`Delete Selection ${index + 1}`}
          className="p-1.5 rounded-md text-[#74766E] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-2.5">
        <label
          htmlFor={`replace-with-${selection.id}`}
          className="block text-xs font-medium text-[#474942]"
        >
          Replace with
        </label>
        <textarea
          ref={textareaRef}
          id={`replace-with-${selection.id}`}
          dir="auto"
          rows={2}
          value={selection.replacementText}
          onChange={(e) => onChangeReplacement(e.target.value)}
          placeholder={
            selection.isOcrLoading || selection.isAnalyzingFont
              ? 'Detecting original text & typography...'
              : selection.originalText
              ? selection.originalText
              : 'Type replacement text in any language...'
          }
          className="mt-1.5 w-full rounded-lg border border-[#DCDCD3] bg-white px-3 py-2 text-sm text-[#1B1C19] placeholder:text-[#909289] focus:border-[#557C2B] focus:outline-none resize-none overflow-hidden"
        />
        {selection.ocrError && (
          <p className="mt-1 text-[11px] text-red-700">{selection.ocrError}</p>
        )}
      </div>

      {/* Auto-detected Font, Style (Thin..Black + Italic), & Image Color */}
      <div className="mt-3 pt-2.5 border-t border-[#EAEAE3]">
        {analysis ? (
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[#6B6D66]">Detected: </span>
                <span className="font-semibold text-[#1B1C19]">
                  {topCandidate?.name ?? analysis.matchedFontFamily}
                </span>
                <span className="ml-1 text-[#4D7529] font-medium">
                  · {formatFontStyleLabel(activeWeight, activeItalic)}
                </span>
                <span className="font-mono text-[#557C2B] tabular-nums ml-1.5">
                  {Math.round((topCandidate?.confidence ?? 0.78) * 100)}%
                </span>
                {analysis.isApproximate && (
                  <span className="ml-1 text-[10px] text-amber-800">
                    (approx)
                  </span>
                )}
              </div>

              <button
                type="button"
                title="Re-detect font, style, and color"
                disabled={isBusyAnalyzing}
                onClick={(e) => {
                  e.stopPropagation();
                  onAnalyzeSingle();
                }}
                className="p-1 rounded text-[#6B6D66] hover:text-[#1B1C19] hover:bg-[#EEEEE9] cursor-pointer disabled:opacity-45 shrink-0"
              >
                <RefreshCw
                  className={`w-3 h-3 ${isBusyAnalyzing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>

            {/* Live Typography Preview matching detected font + style + image color */}
            <div
              className="rounded-lg border border-[#E2E2DA] px-3 py-1.5 flex items-center justify-between gap-2"
              style={{ backgroundColor: activeBgColor }}
            >
              <span
                dir="auto"
                className="truncate text-sm leading-snug"
                style={{
                  fontFamily: `"${activeFont}", "Noto Sans Arabic", "Noto Sans JP", "Noto Sans SC", "Noto Sans KR", "Noto Sans Thai", "Noto Sans Devanagari", "Noto Sans", sans-serif`,
                  fontWeight: activeWeight,
                  fontStyle: activeItalic ? 'italic' : 'normal',
                  color: activeColor,
                }}
              >
                {selection.replacementText ||
                  selection.originalText ||
                  'Sample Match Preview'}
              </span>
              <span
                className="text-[10px] font-mono opacity-80 shrink-0 tabular-nums"
                style={{ color: activeColor }}
              >
                {Math.round(analysis.fontSizePx)}px · {analysis.alignment}
              </span>
            </div>

            {/* Auto-updated controls for Family, Weight/Italic Style, & Color */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2"
            >
              <div className="sm:col-span-5">
                <label
                  htmlFor={`font-override-${selection.id}`}
                  className="block text-[10px] text-[#74766E] mb-0.5"
                >
                  Font family
                </label>
                <select
                  id={`font-override-${selection.id}`}
                  value={activeFont}
                  onChange={(e) => onOverrideFont(e.target.value)}
                  className="w-full rounded-md border border-[#DCDCD3] bg-white px-2 py-1 text-xs text-[#1B1C19] focus:border-[#557C2B] focus:outline-none"
                >
                  {BUNDLED_FONT_CATALOG.map((font) => (
                    <option key={font.family} value={font.family}>
                      {font.family} ({font.classification})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-4">
                <label
                  htmlFor={`style-override-${selection.id}`}
                  className="block text-[10px] text-[#74766E] mb-0.5"
                >
                  Style &amp; weight
                </label>
                <select
                  id={`style-override-${selection.id}`}
                  value={activeStylePreset.id}
                  onChange={(e) => {
                    const preset = FONT_STYLE_PRESETS.find(
                      (p) => p.id === e.target.value
                    );
                    if (preset) {
                      onOverrideStyle(preset.weight, preset.italic);
                    }
                  }}
                  className="w-full rounded-md border border-[#DCDCD3] bg-white px-2 py-1 text-xs text-[#1B1C19] focus:border-[#557C2B] focus:outline-none"
                >
                  {FONT_STYLE_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label} ({preset.weight})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor={`color-override-${selection.id}`}
                  className="block text-[10px] text-[#74766E] mb-0.5"
                >
                  Ink color
                </label>
                <div className="flex items-center gap-1.5 rounded-md border border-[#DCDCD3] bg-white px-1.5 py-0.5 h-[26px]">
                  <input
                    id={`color-override-${selection.id}`}
                    type="color"
                    value={activeColor}
                    onChange={(e) =>
                      onOverrideTextColor(e.target.value.toUpperCase())
                    }
                    className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer shrink-0"
                  />
                  <span className="font-mono text-[10px] text-[#3A3C36] truncate">
                    {activeColor}
                  </span>
                </div>
              </div>
            </div>

            {analysis.freeAlternatives.length > 0 && (
              <p className="text-[11px] text-[#74766E]">
                Similar free fonts: {analysis.freeAlternatives.slice(0, 3).join(', ')}
              </p>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#74766E]">
              {isBusyAnalyzing
                ? 'Analyzing font, weight, italic & ink color...'
                : 'Ready to detect font, style & color'}
            </span>
            <button
              type="button"
              disabled={isBusyAnalyzing}
              onClick={(e) => {
                e.stopPropagation();
                onAnalyzeSingle();
              }}
              className="text-[11px] font-medium text-[#4D7529] hover:text-[#335118] underline underline-offset-2 cursor-pointer disabled:opacity-50"
            >
              {isBusyAnalyzing ? 'Analyzing...' : 'Detect now'}
            </button>
          </div>
        )}
      </div>

      {/* Adjust selection precisely (%) */}
      <div className="mt-2.5 pt-2.5 border-t border-[#EAEAE3]">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowPrecise((prev) => !prev);
          }}
          aria-expanded={showPrecise}
          className="w-full flex items-center justify-between text-[11px] font-medium text-[#5E6059] hover:text-[#1B1C19] cursor-pointer"
        >
          <span>Adjust selection precisely</span>
          {showPrecise ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        {showPrecise && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-2 grid grid-cols-4 gap-2"
          >
            {(
              [
                ['leftPct', 'Left %'],
                ['topPct', 'Top %'],
                ['widthPct', 'Width %'],
                ['heightPct', 'Height %'],
              ] as const
            ).map(([field, label]) => (
              <div key={field}>
                <label
                  htmlFor={`${field}-${selection.id}`}
                  className="block text-[10px] text-[#74766E]"
                >
                  {label}
                </label>
                <input
                  id={`${field}-${selection.id}`}
                  type="number"
                  step="0.5"
                  min={field === 'widthPct' || field === 'heightPct' ? 1 : 0}
                  max={field === 'widthPct' || field === 'heightPct' ? 100 : 99}
                  value={selection[field]}
                  onChange={(e) => handleNumericInput(field, e.target.value)}
                  className="mt-0.5 w-full rounded border border-[#DCDCD3] bg-white px-1.5 py-1 text-xs font-mono tabular-nums text-[#1B1C19] focus:border-[#557C2B] focus:outline-none"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
