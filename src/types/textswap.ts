import type {
  ExportFormat,
  ExportResolution,
  SelectionAnalysisResult,
} from '../lib/analysisSchema.ts';

export type UploadTier = 'free' | 'paid';

export type SamplePresetId = 'cafe-menu' | 'event-poster' | 'retail-card';

export interface UploadedImageInfo {
  id: string;
  name: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  sizeBytes: number;
  width: number;
  height: number;
  previewUrl: string;
  base64: string;
  isSample: boolean;
  presetId?: SamplePresetId;
}

export interface EditorSelection {
  id: string;
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
  originalText: string;
  replacementText: string;
  isOcrLoading: boolean;
  isAnalyzingFont?: boolean;
  ocrError?: string;
  analysis?: SelectionAnalysisResult;
  overrideFontFamily?: string;
  overrideWeight?: number;
  overrideItalic?: boolean;
  overrideTextColorHex?: string;
}

export interface EditedResultState {
  imageDataUrl: string;
  base64: string;
  mimeType: string;
  format: ExportFormat;
  resolution: ExportResolution;
  outputWidth: number;
  outputHeight: number;
  aiMetadataEmbedded: boolean;
  upscaleNote: string | null;
  savedToAccount: boolean;
  ocrVerified: boolean;
  attemptsUsed: number;
  creditsSpent: number;
  plans: Array<{
    selectionId: string;
    lines: string[];
    fontSizePx: number;
    usedScaleRatio: number;
    expandedDownward: boolean;
  }>;
}

export interface DocumentSafetyState {
  allowedForEdit: boolean;
  allowedForFontDetection: boolean;
  documentClass: string;
  confidence: number;
  matchedSignals: string[];
  reason: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'tester' | 'admin';
  credits: number;
  createdAt: string;
}

export interface EnvClientConfig {
  appEnv: 'local' | 'staging' | 'production';
  paymentMode: 'sandbox' | 'live';
  devToolsEnabled: boolean;
}

export interface PaymentRecordClient {
  id: string;
  packId: string;
  packName: string;
  creditsGranted: number;
  amountCents: number;
  currency: string;
  provider: string;
  providerPaymentId: string;
  status: 'pending' | 'paid' | 'failed';
  mode: 'sandbox' | 'live';
  createdAt: string;
  paidAt: string | null;
}

export interface RecentImageItem {
  id: string;
  title: string;
  format: string;
  resolution: string;
  imageDataUrl: string;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  userId: string | null;
  action: string;
  imageHash: string;
  documentClass: string;
  outcome: 'allowed' | 'blocked' | 'completed' | 'refunded';
  details: string;
  createdAt: string;
}

export interface DemoPreset {
  id: SamplePresetId;
  label: string;
  category: string;
  baseImageUrl: string;
  aspectClass: string;
  detectedFont: string;
  beforeSummary: string;
  afterSummary: string;
  sampleFileName: string;
}

export interface FaqEntry {
  id: string;
  question: string;
  answer: string;
}

export interface PricingPlan {
  id: string;
  name: string;
  audience: string;
  priceLabel: string;
  billingNote: string;
  creditsLabel: string;
  maxFileSizeMb: number;
  features: string[];
  highlighted?: boolean;
}

export type InfoModalTopic = 'privacy' | 'terms' | 'refunds' | 'contact';
