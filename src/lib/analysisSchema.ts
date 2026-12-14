import { z } from 'zod';
import { matchFontCandidate } from './fontCatalog.ts';

export const SelectionBoxSchema = z.object({
  id: z.string().min(1).max(64),
  leftPct: z.number().min(0).max(99),
  topPct: z.number().min(0).max(99),
  widthPct: z.number().min(1).max(100),
  heightPct: z.number().min(1).max(100),
  originalText: z.string().max(1000).optional().default(''),
  replacementText: z.string().max(1000).optional().default(''),
});

export type SelectionBox = z.infer<typeof SelectionBoxSchema>;

export const FontCandidateSchema = z.object({
  name: z.string().min(1),
  confidence: z.number().min(0).max(1),
});

export const QuadPointSchema = z.object({
  xPct: z.number().min(0).max(100),
  yPct: z.number().min(0).max(100),
});

export const FontClassificationSchema = z.enum([
  'serif',
  'sans',
  'script',
  'display',
  'mono',
]);

export const TextAlignmentSchema = z.enum(['left', 'center', 'right']);

export const RawAnalyzeResponseSchema = z.object({
  originalText: z.string(),
  lineCount: z.number().int().min(1).max(50),
  fontCandidates: z.array(FontCandidateSchema).min(1).max(5),
  classification: FontClassificationSchema,
  weight: z.number().int().min(100).max(900),
  italic: z.boolean(),
  allCaps: z.boolean(),
  letterSpacingEm: z.number().min(-0.2).max(0.6),
  lineHeight: z.number().min(0.8).max(3.0),
  fontSizePx: z.number().min(6).max(600),
  textColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  backgroundColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  alignment: TextAlignmentSchema,
  quadCorners: z.tuple([
    QuadPointSchema,
    QuadPointSchema,
    QuadPointSchema,
    QuadPointSchema,
  ]),
});

export interface EnrichedFontCandidate {
  name: string;
  confidence: number;
  matchedGoogleFont: string;
  isApproximate: boolean;
}

export interface SelectionAnalysisResult {
  selectionId: string;
  originalText: string;
  lineCount: number;
  fontCandidates: EnrichedFontCandidate[];
  matchedFontFamily: string;
  isApproximate: boolean;
  freeAlternatives: string[];
  classification: z.infer<typeof FontClassificationSchema>;
  weight: number;
  italic: boolean;
  allCaps: boolean;
  letterSpacingEm: number;
  lineHeight: number;
  fontSizePx: number;
  textColorHex: string;
  backgroundColorHex: string;
  alignment: z.infer<typeof TextAlignmentSchema>;
  quadCorners: [
    { xPct: number; yPct: number },
    { xPct: number; yPct: number },
    { xPct: number; yPct: number },
    { xPct: number; yPct: number },
  ];
}

export function stripMarkdownJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

export function parseAnalyzeModelJson(
  rawText: string,
  selectionId: string
): SelectionAnalysisResult {
  const cleaned = stripMarkdownJsonFences(rawText);
  const parsedJson: unknown = JSON.parse(cleaned);
  const validated = RawAnalyzeResponseSchema.parse(parsedJson);

  const top3 = validated.fontCandidates.slice(0, 3);
  const enrichedCandidates: EnrichedFontCandidate[] = top3.map((cand) => {
    const matched = matchFontCandidate(
      cand.name,
      validated.classification,
      cand.confidence
    );
    return {
      name: cand.name,
      confidence: Math.round(cand.confidence * 100) / 100,
      matchedGoogleFont: matched.matchedFamily,
      isApproximate: matched.isApproximate,
    };
  });

  const primary = enrichedCandidates[0];
  const primaryMatch = matchFontCandidate(
    primary.name,
    validated.classification,
    primary.confidence
  );

  return {
    selectionId,
    originalText: validated.originalText.trim(),
    lineCount: validated.lineCount,
    fontCandidates: enrichedCandidates,
    matchedFontFamily: primaryMatch.matchedFamily,
    isApproximate: primaryMatch.isApproximate,
    freeAlternatives: primaryMatch.freeAlternatives,
    classification: validated.classification,
    weight: validated.weight,
    italic: validated.italic,
    allCaps: validated.allCaps,
    letterSpacingEm: validated.letterSpacingEm,
    lineHeight: validated.lineHeight,
    fontSizePx: validated.fontSizePx,
    textColorHex: validated.textColorHex,
    backgroundColorHex: validated.backgroundColorHex,
    alignment: validated.alignment,
    quadCorners: validated.quadCorners,
  };
}

export const OcrLanguageSchema = z
  .enum([
    'auto',
    'ind',
    'eng',
    'vie',
    'jpn',
    'chi_sim',
    'chi_tra',
    'kor',
    'ara',
    'tha',
    'rus',
    'hin',
    'fra',
    'spa',
    'deu',
  ])
  .default('auto');

export const AnalyzeEndpointRequestSchema = z.object({
  imageBase64: z.string().min(20),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  selections: z.array(SelectionBoxSchema).min(1).max(4),
  language: OcrLanguageSchema.optional(),
});

export const OcrEndpointRequestSchema = z.object({
  imageBase64: z.string().min(20),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  box: SelectionBoxSchema,
  language: OcrLanguageSchema.optional(),
});

export const EditSelectionPayloadSchema = z.object({
  id: z.string().min(1),
  leftPct: z.number().min(0).max(99),
  topPct: z.number().min(0).max(99),
  widthPct: z.number().min(1).max(100),
  heightPct: z.number().min(1).max(100),
  originalText: z.string().max(1000).optional().default(''),
  replacementText: z.string().min(1).max(1000),
  overrideFontFamily: z.string().max(100).optional(),
  overrideWeight: z.number().int().min(100).max(900).optional(),
  overrideItalic: z.boolean().optional(),
  overrideTextColorHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  analysis: z
    .object({
      matchedFontFamily: z.string(),
      classification: FontClassificationSchema,
      weight: z.number().int().min(100).max(900),
      italic: z.boolean(),
      allCaps: z.boolean(),
      letterSpacingEm: z.number().min(-0.2).max(0.6),
      lineHeight: z.number().min(0.8).max(3.0),
      fontSizePx: z.number().min(6).max(600),
      textColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      backgroundColorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      alignment: TextAlignmentSchema,
      quadCorners: z.tuple([
        QuadPointSchema,
        QuadPointSchema,
        QuadPointSchema,
        QuadPointSchema,
      ]),
    })
    .optional(),
});

export const ExportResolutionSchema = z.enum([
  'original',
  'hd',
  'fullhd',
  '4k',
]);

export type ExportResolution = z.infer<typeof ExportResolutionSchema>;

export const ExportFormatSchema = z.enum(['png', 'jpeg', 'webp']);

export type ExportFormat = z.infer<typeof ExportFormatSchema>;

export const ExportOptionsSchema = z.object({
  resolution: ExportResolutionSchema.default('original'),
  format: ExportFormatSchema.default('png'),
});

export const EditEndpointRequestSchema = z.object({
  imageBase64: z.string().min(20),
  mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  mode: z.enum(['boxes', 'instruction']),
  selections: z.array(EditSelectionPayloadSchema).max(4).optional().default([]),
  instruction: z.string().max(1000).optional().default(''),
  language: OcrLanguageSchema.optional(),
  exportOptions: ExportOptionsSchema.optional(),
});

export const ExportEndpointRequestSchema = z.object({
  imageBase64: z.string().min(20),
  resolution: ExportResolutionSchema.default('original'),
  format: ExportFormatSchema.default('png'),
  mode: z.enum(['boxes', 'instruction']).optional(),
  selections: z.array(EditSelectionPayloadSchema).max(4).optional(),
  originalImageBase64: z.string().min(20).optional(),
});

