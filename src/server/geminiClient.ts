import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  parseAnalyzeModelJson,
  stripMarkdownJsonFences,
  type SelectionAnalysisResult,
  type SelectionBox,
} from '../lib/analysisSchema.ts';
import { z } from 'zod';
import {
  resolveTesseractLangCode,
  type OcrLanguageId,
} from '../lib/languageSupport.ts';
import {
  analyzeSelectionOpenSource,
  locateInstructionOpenSource,
  recognizeWithTesseract,
} from './openSourceVision.ts';

let cachedAi: GoogleGenAI | null = null;
let geminiBlockedUntilMs = 0;

function getAiClient(): GoogleGenAI | null {
  if (Date.now() < geminiBlockedUntilMs) return null;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

function handleGeminiFailure(error: unknown): void {
  const msg = error instanceof Error ? error.message : String(error);
  // If project free tier is unavailable (403) or rate-limited (429), pause Gemini calls briefly
  // so subsequent requests fall back immediately to our fast open-source Tesseract + CV engine.
  if (
    msg.includes('403') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('API_KEY_INVALID')
  ) {
    geminiBlockedUntilMs = Date.now() + 60_000;
  }
}

export async function runCropOcr(
  cropBase64: string,
  mimeType: string,
  ocrLanguage: OcrLanguageId = 'auto',
  explicitTesseractLang?: string
): Promise<string> {
  const ai = getAiClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cropBase64,
              },
            },
            {
              text: 'Transcribe ONLY the visible text inside this cropped image region verbatim in its exact original language/script, preserving line breaks. Do not translate, quote, or add commentary. If no text is visible, return an empty string.',
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      return (response.text ?? '').trim();
    } catch (error) {
      handleGeminiFailure(error);
    }
  }

  const res = await recognizeWithTesseract(
    Buffer.from(cropBase64, 'base64'),
    explicitTesseractLang || resolveTesseractLangCode(ocrLanguage)
  );
  return res.text;
}

export async function analyzeSelectionTypography(
  cropBase64: string,
  fullImageBase64: string,
  mimeType: string,
  box: SelectionBox,
  imageWidth: number,
  imageHeight: number,
  ocrLanguage: OcrLanguageId = 'auto'
): Promise<SelectionAnalysisResult> {
  const ai = getAiClient();
  if (ai) {
    try {
      const prompt = [
        'You are an expert typographer and computer vision analyst.',
        'Image 1 is the FULL image for context. Image 2 is the CROPPED selection box.',
        `Full image dimensions: ${imageWidth}x${imageHeight} px.`,
        `Selection box (% of full image): left=${box.leftPct.toFixed(2)}%, top=${box.topPct.toFixed(2)}%, width=${box.widthPct.toFixed(2)}%, height=${box.heightPct.toFixed(2)}%.`,
        'Analyze the primary text inside Image 2 (the cropped selection) and return strict JSON matching the schema:',
        '- originalText: exact text inside the box with line breaks.',
        '- lineCount: integer number of lines.',
        '- fontCandidates: top 3 closest real typeface names with confidence 0..1.',
        '- classification: one of serif, sans, script, display, mono.',
        '- weight: CSS numeric weight (100..900, e.g. 400, 600, 700).',
        '- italic: boolean.',
        '- allCaps: boolean.',
        '- letterSpacingEm: estimated tracking in em (-0.05 to 0.4).',
        '- lineHeight: multiplier (e.g. 1.15).',
        '- fontSizePx: estimated font height in pixels relative to the FULL image dimensions.',
        '- textColorHex: 6-digit hex color of the text ink (e.g. #1F1B18).',
        '- backgroundColorHex: 6-digit hex color of the surface behind the text (e.g. #F4F0E8).',
        '- alignment: left, center, or right.',
        '- quadCorners: 4 corner points [topLeft, topRight, bottomRight, bottomLeft] of the text plane in FULL image % coordinates (0..100), capturing any perspective tilt or rotation.',
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType, data: fullImageBase64 } },
            { inlineData: { mimeType, data: cropBase64 } },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              originalText: { type: Type.STRING },
              lineCount: { type: Type.INTEGER },
              fontCandidates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    confidence: { type: Type.NUMBER },
                  },
                  required: ['name', 'confidence'],
                },
              },
              classification: { type: Type.STRING },
              weight: { type: Type.INTEGER },
              italic: { type: Type.BOOLEAN },
              allCaps: { type: Type.BOOLEAN },
              letterSpacingEm: { type: Type.NUMBER },
              lineHeight: { type: Type.NUMBER },
              fontSizePx: { type: Type.NUMBER },
              textColorHex: { type: Type.STRING },
              backgroundColorHex: { type: Type.STRING },
              alignment: { type: Type.STRING },
              quadCorners: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    xPct: { type: Type.NUMBER },
                    yPct: { type: Type.NUMBER },
                  },
                  required: ['xPct', 'yPct'],
                },
              },
            },
            required: [
              'originalText',
              'lineCount',
              'fontCandidates',
              'classification',
              'weight',
              'italic',
              'allCaps',
              'letterSpacingEm',
              'lineHeight',
              'fontSizePx',
              'textColorHex',
              'backgroundColorHex',
              'alignment',
              'quadCorners',
            ],
          },
        },
      });

      const rawText = response.text ?? '';
      return parseAnalyzeModelJson(rawText, box.id);
    } catch (error) {
      handleGeminiFailure(error);
    }
  }

  return analyzeSelectionOpenSource(
    cropBase64,
    box,
    imageWidth,
    imageHeight,
    ocrLanguage
  );
}

const InstructionLocateSchema = z.object({
  leftPct: z.number().min(0).max(95),
  topPct: z.number().min(0).max(95),
  widthPct: z.number().min(2).max(100),
  heightPct: z.number().min(2).max(100),
  originalText: z.string(),
  replacementText: z.string().min(1),
});

export async function locateInstructionEdit(
  fullImageBase64: string,
  mimeType: string,
  instruction: string,
  imageWidth: number,
  imageHeight: number,
  ocrLanguage: OcrLanguageId = 'auto'
): Promise<z.infer<typeof InstructionLocateSchema>> {
  const ai = getAiClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { inlineData: { mimeType, data: fullImageBase64 } },
            {
              text: `The user wants to edit text on this image using the instruction: "${instruction}". Locate the target text region as percentage coordinates (0..100) and extract originalText and replacementText.`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              leftPct: { type: Type.NUMBER },
              topPct: { type: Type.NUMBER },
              widthPct: { type: Type.NUMBER },
              heightPct: { type: Type.NUMBER },
              originalText: { type: Type.STRING },
              replacementText: { type: Type.STRING },
            },
            required: [
              'leftPct',
              'topPct',
              'widthPct',
              'heightPct',
              'originalText',
              'replacementText',
            ],
          },
        },
      });

      const parsed = JSON.parse(stripMarkdownJsonFences(response.text ?? '{}'));
      return InstructionLocateSchema.parse(parsed);
    } catch (error) {
      handleGeminiFailure(error);
    }
  }

  return locateInstructionOpenSource(
    Buffer.from(fullImageBase64, 'base64'),
    imageWidth,
    imageHeight,
    instruction,
    ocrLanguage
  );
}
