import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUp,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Globe,
  Loader2,
  Plus,
  RefreshCw,
  ScanText,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { DEMO_PRESETS, HERO_HIGHLIGHTS } from '../data/landingContent.ts';
import type {
  ExportFormat,
  ExportResolution,
  SelectionAnalysisResult,
} from '../lib/analysisSchema.ts';
import {
  OCR_LANGUAGE_OPTIONS,
  type OcrLanguageId,
} from '../lib/languageSupport.ts';
import type {
  AuthUser,
  DocumentSafetyState,
  EditedResultState,
  EditorSelection,
  RecentImageItem,
  SamplePresetId,
  UploadTier,
  UploadedImageInfo,
} from '../types/textswap.ts';
import {
  buildSampleUploadFile,
  formatFileSize,
  validateUploadFile,
} from '../utils/samplePosters.ts';
import { InteractiveBoxCanvas } from './InteractiveBoxCanvas.tsx';
import { SelectionCard } from './SelectionCard.tsx';

interface HeroDropzoneProps {
  uploadedImage: UploadedImageInfo | null;
  creditsAvailable: number;
  costPerEdit: number;
  fourKCost: number;
  authUser: AuthUser | null;
  authToken: string | null;
  recentImages: RecentImageItem[];
  onCreditsChange: (nextCredits: number) => void;
  onRecentImagesChange: (items: RecentImageItem[]) => void;
  onOpenAccountModal: (tab: 'account' | 'billing') => void;
  onImageLoaded: (info: UploadedImageInfo) => void;
  onClearImage: () => void;
  uploadTriggerRef?: React.RefObject<HTMLButtonElement | null>;
}

const MAX_SELECTIONS = 4;

const RESOLUTION_OPTIONS: Array<{
  id: ExportResolution;
  label: string;
}> = [
  { id: 'original', label: 'Original' },
  { id: 'hd', label: 'HD (1280)' },
  { id: 'fullhd', label: 'Full HD (1920)' },
  { id: '4k', label: '4K (3840)' },
];

const FORMAT_OPTIONS: Array<{ id: ExportFormat; label: string; ext: string }> = [
  { id: 'png', label: 'PNG', ext: 'png' },
  { id: 'jpeg', label: 'JPG', ext: 'jpg' },
  { id: 'webp', label: 'WebP', ext: 'webp' },
];

function readImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('Could not decode image dimensions.'));
    img.src = url;
  });
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read image bytes.'));
    reader.readAsDataURL(file);
  });
}

export const HeroDropzone: React.FC<HeroDropzoneProps> = ({
  uploadedImage,
  creditsAvailable,
  costPerEdit,
  fourKCost,
  authUser,
  authToken,
  recentImages,
  onCreditsChange,
  onRecentImagesChange,
  onOpenAccountModal,
  onImageLoaded,
  onClearImage,
  uploadTriggerRef,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadTier, setUploadTier] = useState<UploadTier>('free');
  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [sampleIndex, setSampleIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Stage 2: Box selections, language, & alternative instruction mode
  const [selections, setSelections] = useState<EditorSelection[]>([]);
  const [activeSelectionId, setActiveSelectionId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState<'boxes' | 'instruction'>('boxes');
  const [instructionText, setInstructionText] = useState('');
  const [textLanguage, setTextLanguage] = useState<OcrLanguageId>('auto');

  // Stage 3, 4, 5 & 7 state
  const [exportResolution, setExportResolution] =
    useState<ExportResolution>('original');
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png');
  const [isScreeningDoc, setIsScreeningDoc] = useState(false);
  const [safetyCheck, setSafetyCheck] = useState<DocumentSafetyState | null>(null);
  const [isAnalyzingFonts, setIsAnalyzingFonts] = useState(false);
  const [isEditingImage, setIsEditingImage] = useState(false);
  const [isReExporting, setIsReExporting] = useState(false);
  const [editedResult, setEditedResult] = useState<EditedResultState | null>(null);
  const [showOriginalInResult, setShowOriginalInResult] = useState(false);
  const [sessionRecentImages, setSessionRecentImages] = useState<RecentImageItem[]>(
    []
  );
  const [collisionAlert, setCollisionAlert] = useState<{
    message: string;
    selectionId: string;
    suggestedShortText?: string;
  } | null>(null);
  const [refundNotice, setRefundNotice] = useState<string | null>(null);

  const authHeaders = useMemo((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const activeCreditCost = exportResolution === '4k' ? fourKCost : costPerEdit;
  const canEditDocument = !safetyCheck || safetyCheck.allowedForEdit;
  const displayedRecentImages = authUser ? recentImages : sessionRecentImages;

  const detectSeqRef = useRef<Record<string, number>>({});
  const coordDebounceRef = useRef<Record<string, ReturnType<typeof setTimeout>>>(
    {}
  );

  const screenUploadedDocument = async (base64: string, fileName: string) => {
    setIsScreeningDoc(true);
    setSafetyCheck(null);
    try {
      const response = await fetch('/api/screen-document', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ imageBase64: base64, fileName }),
      });
      if (response.ok) {
        const data = (await response.json()) as DocumentSafetyState;
        setSafetyCheck(data);
      }
    } catch {
      // Server also enforces screening at edit-time
    } finally {
      setIsScreeningDoc(false);
    }
  };

  /**
   * Automatically detects OCR text, font family, style (Thin..Black + Italic/Bold Italic),
   * alignment, and ink color directly from the image crop whenever a box is created, moved,
   * resized, or edited via % coordinates.
   */
  const runAutoDetectSelection = async (
    image: UploadedImageInfo,
    box: {
      id: string;
      leftPct: number;
      topPct: number;
      widthPct: number;
      heightPct: number;
    },
    langOverride?: OcrLanguageId
  ) => {
    const seq = (detectSeqRef.current[box.id] ?? 0) + 1;
    detectSeqRef.current[box.id] = seq;
    const activeLang = langOverride ?? textLanguage;

    setSelections((prev) =>
      prev.map((s) =>
        s.id === box.id
          ? {
              ...s,
              isOcrLoading: true,
              isAnalyzingFont: true,
              ocrError: undefined,
            }
          : s
      )
    );

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          imageBase64: image.base64,
          mimeType: image.mimeType,
          language: activeLang,
          selections: [
            {
              id: box.id,
              leftPct: box.leftPct,
              topPct: box.topPct,
              widthPct: box.widthPct,
              heightPct: box.heightPct,
            },
          ],
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Font detection request failed');
      }

      // Discard stale response if user kept moving/resizing the box
      if (detectSeqRef.current[box.id] !== seq) return;

      const found: SelectionAnalysisResult | undefined = data.analyses?.[0];
      setSelections((prev) =>
        prev.map((s) =>
          s.id === box.id
            ? {
                ...s,
                isOcrLoading: false,
                isAnalyzingFont: false,
                originalText: found?.originalText ?? s.originalText,
                analysis: found ?? s.analysis,
                // Automatically sync font, weight/italic style, and ink color to new detection
                overrideFontFamily: undefined,
                overrideWeight: undefined,
                overrideItalic: undefined,
                overrideTextColorHex: undefined,
              }
            : s
        )
      );
    } catch (err) {
      if (detectSeqRef.current[box.id] !== seq) return;
      const msg = err instanceof Error ? err.message : 'Could not analyze selection.';
      setSelections((prev) =>
        prev.map((s) =>
          s.id === box.id
            ? {
                ...s,
                isOcrLoading: false,
                isAnalyzingFont: false,
                ocrError: msg,
              }
            : s
        )
      );
    }
  };

  const processFile = async (
    file: File,
    options?: { isSample?: boolean; presetId?: SamplePresetId }
  ) => {
    setErrorMessage(null);
    setCollisionAlert(null);
    setRefundNotice(null);
    setEditedResult(null);
    setSafetyCheck(null);

    const effectiveTier: UploadTier =
      authUser && creditsAvailable > 20 ? 'paid' : uploadTier;
    const validation = validateUploadFile(file, effectiveTier);
    if (!validation.valid) {
      setErrorMessage(validation.error ?? 'Invalid file.');
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const [{ width, height }, base64] = await Promise.all([
        readImageDimensions(objectUrl),
        fileToBase64(file),
      ]);

      const info: UploadedImageInfo = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        mimeType: file.type as UploadedImageInfo['mimeType'],
        sizeBytes: file.size,
        width,
        height,
        previewUrl: objectUrl,
        base64,
        isSample: Boolean(options?.isSample),
        presetId: options?.presetId,
      };

      setSelections([]);
      setActiveSelectionId(null);
      setEditMode((prev) => (instructionText.trim() ? prev : 'boxes'));
      onImageLoaded(info);
      void screenUploadedDocument(base64, file.name);
    } catch {
      URL.revokeObjectURL(objectUrl);
      setErrorMessage('The selected file could not be opened as an image.');
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      void processFile(file);
    }
    event.target.value = '';
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void processFile(file);
    }
  };

  const handleTrySample = async () => {
    if (isLoadingSample) return;
    setIsLoadingSample(true);
    setErrorMessage(null);
    try {
      const preset = DEMO_PRESETS[sampleIndex % DEMO_PRESETS.length];
      const sampleFile = await buildSampleUploadFile(preset.id);
      await processFile(sampleFile, { isSample: true, presetId: preset.id });
      setSampleIndex((prev) => prev + 1);
    } catch {
      setErrorMessage(
        'Unable to prepare sample image. Please try uploading a file.'
      );
    } finally {
      setIsLoadingSample(false);
    }
  };

  const openPicker = () => {
    fileInputRef.current?.click();
  };

  const createSelection = (box: {
    leftPct: number;
    topPct: number;
    widthPct: number;
    heightPct: number;
  }) => {
    if (!uploadedImage || selections.length >= MAX_SELECTIONS) return;

    const id = `sel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newSel: EditorSelection = {
      id,
      ...box,
      originalText: '',
      replacementText: '',
      isOcrLoading: true,
      isAnalyzingFont: true,
    };

    setEditMode('boxes');
    setSelections((prev) => [...prev, newSel]);
    setActiveSelectionId(id);
    setCollisionAlert(null);
    void runAutoDetectSelection(uploadedImage, { id, ...box });
  };

  const handleAddBoxButton = () => {
    if (selections.length >= MAX_SELECTIONS) return;
    const offset = selections.length * 6;
    createSelection({
      leftPct: Math.min(55, 25 + offset),
      topPct: Math.min(68, 36 + offset),
      widthPct: 46,
      heightPct: 16,
    });
  };

  const handleUpdateBoxCoords = (
    id: string,
    coords: {
      leftPct: number;
      topPct: number;
      widthPct: number;
      heightPct: number;
    },
    commit: boolean
  ) => {
    setSelections((prev) =>
      prev.map((s) =>
        s.id === id
          ? {
              ...s,
              ...coords,
              isAnalyzingFont: commit ? true : s.isAnalyzingFont,
            }
          : s
      )
    );
    if (commit && uploadedImage) {
      void runAutoDetectSelection(uploadedImage, { id, ...coords });
    }
  };

  const handleCoordInputChange = (
    id: string,
    field: 'leftPct' | 'topPct' | 'widthPct' | 'heightPct',
    value: number
  ) => {
    const current = selections.find((s) => s.id === id);
    if (!current) return;

    const nextCoords = {
      leftPct: current.leftPct,
      topPct: current.topPct,
      widthPct: current.widthPct,
      heightPct: current.heightPct,
      [field]: value,
    };
    if (nextCoords.leftPct + nextCoords.widthPct > 100) {
      nextCoords.widthPct = Math.max(
        1,
        Math.round((100 - nextCoords.leftPct) * 10) / 10
      );
    }
    if (nextCoords.topPct + nextCoords.heightPct > 100) {
      nextCoords.heightPct = Math.max(
        1,
        Math.round((100 - nextCoords.topPct) * 10) / 10
      );
    }

    setSelections((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...nextCoords } : s))
    );

    if (uploadedImage) {
      if (coordDebounceRef.current[id]) {
        clearTimeout(coordDebounceRef.current[id]);
      }
      coordDebounceRef.current[id] = setTimeout(() => {
        void runAutoDetectSelection(uploadedImage, { id, ...nextCoords });
      }, 280);
    }
  };

  const handleDeleteSelection = (id: string) => {
    setSelections((prev) => {
      const filtered = prev.filter((s) => s.id !== id);
      if (activeSelectionId === id) {
        setActiveSelectionId(filtered[0]?.id ?? null);
      }
      return filtered;
    });
    setCollisionAlert(null);
  };

  const handleAnalyzeSelections = async (
    targetIds?: string[],
    langOverride?: OcrLanguageId
  ) => {
    if (!uploadedImage || selections.length === 0) return;
    const toAnalyze = targetIds
      ? selections.filter((s) => targetIds.includes(s.id))
      : selections;
    if (toAnalyze.length === 0) return;
    const activeLang = langOverride ?? textLanguage;

    setIsAnalyzingFonts(true);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          imageBase64: uploadedImage.base64,
          mimeType: uploadedImage.mimeType,
          language: activeLang,
          selections: toAnalyze.map((s) => ({
            id: s.id,
            leftPct: s.leftPct,
            topPct: s.topPct,
            widthPct: s.widthPct,
            heightPct: s.heightPct,
            originalText: s.originalText,
            replacementText: s.replacementText,
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Font analysis failed.');
      }

      const analyses: SelectionAnalysisResult[] = data.analyses ?? [];
      setSelections((prev) =>
        prev.map((sel) => {
          const found = analyses.find((a) => a.selectionId === sel.id);
          if (!found) return sel;
          return {
            ...sel,
            originalText: found.originalText || sel.originalText,
            analysis: found,
            overrideFontFamily: undefined,
            overrideWeight: undefined,
            overrideItalic: undefined,
            overrideTextColorHex: undefined,
          };
        })
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Font analysis failed.'
      );
    } finally {
      setIsAnalyzingFonts(false);
    }
  };

  const handleRunEdit = async () => {
    if (!uploadedImage) {
      openPicker();
      return;
    }

    if (!canEditDocument) {
      setErrorMessage(
        safetyCheck?.reason ||
          'Text editing is disabled for sensitive official or financial documents.'
      );
      return;
    }

    setErrorMessage(null);
    setCollisionAlert(null);
    setRefundNotice(null);

    if (editMode === 'boxes') {
      if (selections.length === 0) {
        setErrorMessage(
          'Draw a box on the image or switch to instruction mode.'
        );
        return;
      }
      const missingText = selections.some((s) => !s.replacementText.trim());
      if (missingText) {
        setErrorMessage(
          'Enter replacement text in "Replace with" for every selection.'
        );
        return;
      }
    } else if (!instructionText.trim()) {
      setErrorMessage('Describe the text change you want to make.');
      return;
    }

    setIsEditingImage(true);
    try {
      const response = await fetch('/api/edit', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          imageBase64: uploadedImage.base64,
          mimeType: uploadedImage.mimeType,
          mode: editMode,
          language: textLanguage,
          selections:
            editMode === 'boxes'
              ? selections.map((s) => ({
                  id: s.id,
                  leftPct: s.leftPct,
                  topPct: s.topPct,
                  widthPct: s.widthPct,
                  heightPct: s.heightPct,
                  originalText: s.originalText,
                  replacementText: s.replacementText,
                  overrideFontFamily: s.overrideFontFamily,
                  overrideWeight: s.overrideWeight,
                  overrideItalic: s.overrideItalic,
                  overrideTextColorHex: s.overrideTextColorHex,
                  analysis: s.analysis
                    ? {
                        matchedFontFamily: s.analysis.matchedFontFamily,
                        classification: s.analysis.classification,
                        weight: s.analysis.weight,
                        italic: s.analysis.italic,
                        allCaps: s.analysis.allCaps,
                        letterSpacingEm: s.analysis.letterSpacingEm,
                        lineHeight: s.analysis.lineHeight,
                        fontSizePx: s.analysis.fontSizePx,
                        textColorHex: s.analysis.textColorHex,
                        backgroundColorHex: s.analysis.backgroundColorHex,
                        alignment: s.analysis.alignment,
                        quadCorners: s.analysis.quadCorners,
                      }
                    : undefined,
                }))
              : [],
          instruction: editMode === 'instruction' ? instructionText : '',
          exportOptions: {
            resolution: exportResolution,
            format: exportFormat,
          },
        }),
      });

      const data = await response.json();
      if (typeof data.creditsAvailable === 'number') {
        onCreditsChange(data.creditsAvailable);
      }

      if (!response.ok) {
        if (response.status === 402) {
          onOpenAccountModal('billing');
          throw new Error(data.error || 'Insufficient credits.');
        }
        if (response.status === 422 && data.collision) {
          setCollisionAlert({
            message: data.error,
            selectionId: data.collision.selectionId,
            suggestedShortText: data.collision.suggestedShortText,
          });
          return;
        }
        if (response.status === 422 && data.refunded) {
          setRefundNotice(data.error);
          return;
        }
        throw new Error(data.error || 'Failed to edit image.');
      }

      const dataUrl = `data:${data.mimeType ?? 'image/png'};base64,${data.editedImageBase64}`;
      const resultState: EditedResultState = {
        imageDataUrl: dataUrl,
        base64: data.editedImageBase64,
        mimeType: data.mimeType ?? 'image/png',
        format: data.format ?? exportFormat,
        resolution: data.resolution ?? exportResolution,
        outputWidth: data.outputWidth ?? uploadedImage.width,
        outputHeight: data.outputHeight ?? uploadedImage.height,
        aiMetadataEmbedded: Boolean(data.aiMetadataEmbedded),
        upscaleNote: data.upscaleNote ?? null,
        savedToAccount: Boolean(data.savedToAccount),
        ocrVerified: Boolean(data.ocrVerified),
        attemptsUsed: data.attemptsUsed ?? 1,
        creditsSpent: data.creditsSpent ?? activeCreditCost,
        plans: data.plans ?? [],
      };
      setEditedResult(resultState);
      setShowOriginalInResult(false);

      if (data.recentImages) {
        onRecentImagesChange(data.recentImages);
      } else {
        const title =
          editMode === 'boxes'
            ? selections.map((s) => s.replacementText.trim()).join(' · ')
            : instructionText.trim();
        setSessionRecentImages((prev) =>
          [
            {
              id: `sess-${Date.now()}`,
              title: title.slice(0, 60) || uploadedImage.name,
              format: resultState.format,
              resolution: resultState.resolution,
              imageDataUrl: dataUrl,
              createdAt: new Date().toISOString(),
            },
            ...prev,
          ].slice(0, 6)
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Editing failed.');
    } finally {
      setIsEditingImage(false);
    }
  };

  const handleChangeResultExport = async (
    nextResolution: ExportResolution,
    nextFormat: ExportFormat
  ) => {
    setExportResolution(nextResolution);
    setExportFormat(nextFormat);
    if (!editedResult) return;

    setIsReExporting(true);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/export', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          imageBase64: editedResult.base64,
          resolution: nextResolution,
          format: nextFormat,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Export conversion failed.');
      }

      const dataUrl = `data:${data.mimeType};base64,${data.exportedImageBase64}`;
      setEditedResult((prev) =>
        prev
          ? {
              ...prev,
              imageDataUrl: dataUrl,
              base64: data.exportedImageBase64,
              mimeType: data.mimeType,
              format: data.format,
              resolution: data.resolution,
              outputWidth: data.outputWidth,
              outputHeight: data.outputHeight,
              upscaleNote: data.upscaleNote ?? null,
            }
          : null
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsReExporting(false);
    }
  };

  const triggerDownload = (dataUrl: string, fileName: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    link.click();
  };

  const handleDownloadResult = () => {
    if (!editedResult || !uploadedImage) return;
    const ext =
      FORMAT_OPTIONS.find((f) => f.id === editedResult.format)?.ext ?? 'png';
    const base = uploadedImage.name.replace(/\.[^.]+$/, '');
    triggerDownload(
      editedResult.imageDataUrl,
      `${base}-textswap-${editedResult.resolution}.${ext}`
    );
  };

  const handleClearRecent = async () => {
    if (authToken) {
      await fetch('/api/recent-images', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      onRecentImagesChange([]);
    } else {
      setSessionRecentImages([]);
    }
  };

  const currentFormatLabel =
    FORMAT_OPTIONS.find((f) => f.id === (editedResult?.format ?? exportFormat))
      ?.label ?? 'PNG';
  const maxLimitLabel =
    authUser && creditsAvailable > 20
      ? 'up to 10 MB'
      : uploadTier === 'free'
      ? 'up to 3 MB'
      : 'up to 10 MB';

  return (
    <section id="top" className="pt-10 pb-14 sm:pt-14 sm:pb-20 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto text-center">
        <div className="inline-flex items-center gap-2 text-xs font-medium tracking-[0.14em] text-[#6B6D66] uppercase">
          <span
            aria-hidden="true"
            className="w-4 h-4 rounded border border-[#D4D4CC] bg-white inline-flex items-center justify-center font-serif text-[10px] font-semibold text-[#1B1C19] normal-case tracking-normal"
          >
            T
          </span>
          <span>AI Image Text Editor</span>
        </div>

        <h1 className="mt-5 font-display text-[clamp(2.5rem,5.2vw,4rem)] font-bold tracking-tight text-[#1B1C19] leading-[1.08] mx-auto max-w-3xl">
          Edit text{' '}
          <span className="relative inline-block px-1.5 bg-[#E3F0CE] border-r-2 border-b-2 border-[#8BB356]/75">
            in image.
          </span>
        </h1>

        <div className="relative mt-5 max-w-2xl mx-auto">
          <p className="text-sm sm:text-base text-[#5E6059] leading-relaxed">
            Replace words, fix typos and change prices in your own images.
            <br className="hidden sm:inline" /> Upload a PNG, JPG or WebP. Select text or describe your edit, then download the result.
          </p>

          <p
            aria-hidden="true"
            className="hidden lg:block absolute -right-36 -bottom-1 font-serif italic text-[13px] leading-tight text-[#7D7F77] -rotate-6 select-none text-left"
          >
            a small edit,
            <br />a big difference ↘
          </p>
        </div>

        <div
          aria-label="Key product highlights"
          className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-medium text-[#70726A]"
        >
          {HERO_HIGHLIGHTS.map((item) => (
            <span key={item} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="text-[#9B9D94]">
                •
              </span>
              <span>{item}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Main Two-Column Studio Workspace Card */}
      <div className="max-w-5xl mx-auto mt-10">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileChange}
          className="sr-only"
          aria-label="Upload an image file (PNG, JPG, or WebP)"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 px-1 text-xs">
          <span className="font-medium tracking-[0.12em] uppercase text-[#7A7C73]">
            Your image, a little better
          </span>

          <div className="flex flex-wrap items-center gap-3 text-[#7A7C73]">
            <span className="font-mono tabular-nums">
              PNG, JPG, WebP · {maxLimitLabel}
            </span>
            <div
              role="group"
              aria-label="Upload size tier"
              className="inline-flex items-center gap-0.5 p-0.5 bg-[#EBEBE5] rounded-md"
            >
              <button
                type="button"
                onClick={() => {
                  setUploadTier('free');
                  setErrorMessage(null);
                }}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  uploadTier === 'free'
                    ? 'bg-white text-[#1B1C19] shadow-2xs'
                    : 'text-[#6B6D66] hover:text-[#1B1C19]'
                }`}
              >
                Free 3 MB
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadTier('paid');
                  setErrorMessage(null);
                }}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  uploadTier === 'paid'
                    ? 'bg-white text-[#1B1C19] shadow-2xs'
                    : 'text-[#6B6D66] hover:text-[#1B1C19]'
                }`}
              >
                Paid 10 MB
              </button>
            </div>
          </div>
        </div>

        {/* Unified White Studio Container */}
        <div className="rounded-2xl border border-[#E4E4DC] bg-white shadow-[0_1px_3px_rgba(27,28,25,0.04)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* Left Column: "Original image" & Interactive Box Canvas (or Stage 5 Result view) */}
          <div className="lg:col-span-7 p-4 sm:p-5 lg:border-r border-b lg:border-b-0 border-[#EAEAE3] flex flex-col">
            {!uploadedImage ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex-1 min-h-[370px] sm:min-h-[430px] rounded-xl border transition-colors p-6 flex flex-col items-center justify-center text-center ${
                  isDragging
                    ? 'border-[#658E38] bg-[#F1F6E9]'
                    : 'border-transparent bg-[#EEEEE9]'
                }`}
              >
                <div
                  aria-hidden="true"
                  className="relative w-16 h-16 mb-5 flex items-center justify-center"
                >
                  <div className="absolute w-11 h-12 rounded-md bg-[#E1E3D8] rotate-6 translate-x-1.5 translate-y-0.5 border border-[#D4D6CA]" />
                  <div className="relative w-11 h-12 rounded-md bg-white -rotate-6 border border-[#DCDCD3] shadow-xs flex items-center justify-center">
                    <span className="font-serif text-lg font-semibold text-[#1B1C19]">
                      Aa
                    </span>
                  </div>
                  <span className="absolute -top-0.5 right-0.5 text-xs text-[#6E9440] font-semibold">
                    ✦
                  </span>
                </div>

                <h2 className="font-display text-lg sm:text-xl font-semibold text-[#1B1C19]">
                  Start with your image.
                </h2>
                <p className="mt-2 text-xs sm:text-sm text-[#6B6D66] max-w-xs leading-relaxed">
                  A menu, a poster, a little typo.
                  <br />
                  Drop it here and let&apos;s fix the words.
                </p>

                <div className="mt-6 flex flex-col items-center gap-3">
                  <button
                    ref={uploadTriggerRef}
                    type="button"
                    onClick={openPicker}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1B1C19] rounded-lg hover:bg-[#30322C] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                    Upload an image
                  </button>

                  <button
                    type="button"
                    onClick={handleTrySample}
                    disabled={isLoadingSample}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#5E6059] hover:text-[#1B1C19] underline underline-offset-4 decoration-[#C8C9C0] hover:decoration-[#1B1C19] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <span>
                      {isLoadingSample
                        ? 'Preparing sample image...'
                        : 'Or try our sample image'}
                    </span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <p className="mt-7 text-[11px] text-[#84867E]">
                  Your original is never published. Ephemeral originals deleted after processing.
                </p>
              </div>
            ) : editedResult ? (
              <div className="flex-1 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <CheckCircle2
                      className="w-4 h-4 text-[#557C2B]"
                      aria-hidden="true"
                    />
                    <span className="font-display text-sm font-semibold text-[#1B1C19]">
                      Your edit
                    </span>
                    <span className="text-[11px] font-mono text-[#6B6D66] tabular-nums">
                      {editedResult.outputWidth}×{editedResult.outputHeight} · OCR verified ({editedResult.attemptsUsed}x)
                    </span>
                  </div>

                  <div className="inline-flex items-center gap-1 p-0.5 bg-[#EEEEE9] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setShowOriginalInResult(true)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        showOriginalInResult
                          ? 'bg-white text-[#1B1C19] shadow-2xs'
                          : 'text-[#6B6D66] hover:text-[#1B1C19]'
                      }`}
                    >
                      Show original
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowOriginalInResult(false)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                        !showOriginalInResult
                          ? 'bg-white text-[#1B1C19] shadow-2xs'
                          : 'text-[#6B6D66] hover:text-[#1B1C19]'
                      }`}
                    >
                      Show edit
                    </button>
                  </div>
                </div>

                <div className="relative flex-1 min-h-[340px] rounded-xl bg-[#EEEEE9] p-3 flex items-center justify-center">
                  <img
                    src={
                      showOriginalInResult
                        ? uploadedImage.previewUrl
                        : editedResult.imageDataUrl
                    }
                    alt={
                      showOriginalInResult
                        ? 'Original uploaded image'
                        : 'Edited result image'
                    }
                    referrerPolicy="no-referrer"
                    className="max-h-[430px] w-auto max-w-full object-contain rounded-lg"
                  />
                  {isReExporting && (
                    <div className="absolute inset-0 bg-white/60 rounded-xl flex items-center justify-center">
                      <Loader2 className="w-5 h-5 animate-spin text-[#1B1C19]" />
                    </div>
                  )}
                </div>

                {/* Stage 5 Export Controls & AI Metadata Status */}
                <div className="mt-3 pt-3 border-t border-[#EAEAE3] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-3 text-[#5E6059]">
                      {editedResult.savedToAccount ? (
                        <span className="font-medium text-[#4D7529]">
                          Saved to your account
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenAccountModal('account')}
                          className="underline underline-offset-2 hover:text-[#1B1C19] cursor-pointer"
                        >
                          Sign in to save up to 6 edits to your account
                        </button>
                      )}
                      {editedResult.aiMetadataEmbedded && (
                        <span className="font-mono text-[#74766E]">
                          Metadata: edited with AI
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Export resolution"
                        value={editedResult.resolution}
                        disabled={isReExporting}
                        onChange={(e) =>
                          void handleChangeResultExport(
                            e.target.value as ExportResolution,
                            editedResult.format
                          )
                        }
                        className="rounded-md border border-[#D4D4CC] bg-[#F7F7F4] px-2.5 py-1.5 text-xs font-medium text-[#1B1C19]"
                      >
                        {RESOLUTION_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Export format"
                        value={editedResult.format}
                        disabled={isReExporting}
                        onChange={(e) =>
                          void handleChangeResultExport(
                            editedResult.resolution,
                            e.target.value as ExportFormat
                          )
                        }
                        className="rounded-md border border-[#D4D4CC] bg-[#F7F7F4] px-2.5 py-1.5 text-xs font-medium text-[#1B1C19]"
                      >
                        {FORMAT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditedResult(null)}
                        className="px-3.5 py-2 text-xs font-medium text-[#3A3C36] bg-[#F7F7F4] border border-[#D4D4CC] rounded-lg hover:bg-[#EEEEE9] cursor-pointer"
                      >
                        Restore original &amp; edit again
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadResult}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1B1C19] rounded-lg hover:bg-[#30322C] cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        Download {currentFormatLabel}
                      </button>
                    </div>
                  </div>

                  {editedResult.upscaleNote && (
                    <p className="text-[11px] text-[#74766E]">
                      {editedResult.upscaleNote}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                  <div className="min-w-0">
                    <h2 className="font-display text-sm font-semibold text-[#1B1C19]">
                      Original image
                    </h2>
                    <p className="text-[11px] font-mono text-[#74766E] tabular-nums truncate">
                      {uploadedImage.name} · {uploadedImage.width}×{uploadedImage.height} ·{' '}
                      {formatFileSize(uploadedImage.sizeBytes)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={openPicker}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#474942] bg-[#F7F7F4] border border-[#E2E2DA] rounded-md hover:bg-[#EEEEE8] transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      Replace image
                    </button>

                    <button
                      type="button"
                      onClick={handleAddBoxButton}
                      disabled={selections.length >= MAX_SELECTIONS}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#1B1C19] bg-[#E3F0CE] border border-[#C3DBA0] rounded-md hover:bg-[#D6E8B9] transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      Add box
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSelections([]);
                        setActiveSelectionId(null);
                        setEditedResult(null);
                        setCollisionAlert(null);
                        setRefundNotice(null);
                        setSafetyCheck(null);
                        onClearImage();
                      }}
                      aria-label="Remove uploaded image"
                      className="inline-flex items-center justify-center p-1.5 text-[#6B6D66] hover:text-[#1B1C19] border border-[#E2E2DA] rounded-md hover:bg-[#F7F7F4] transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <InteractiveBoxCanvas
                  imageUrl={uploadedImage.previewUrl}
                  imageAlt={`Interactive selection canvas for ${uploadedImage.name}`}
                  selections={selections}
                  activeSelectionId={activeSelectionId}
                  maxBoxes={MAX_SELECTIONS}
                  onSelectBox={(id) => setActiveSelectionId(id)}
                  onCreateBox={createSelection}
                  onUpdateBoxCoords={handleUpdateBoxCoords}
                />

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6D66]">
                  <span>
                    Describe your edit, or draw a box to replace text ({selections.length}/{MAX_SELECTIONS} boxes).
                  </span>
                  {isScreeningDoc && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-mono">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Screening safety...
                    </span>
                  )}
                </div>

                {safetyCheck && !safetyCheck.allowedForEdit && (
                  <div
                    role="alert"
                    className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-900 flex items-start gap-2.5"
                  >
                    <ShieldAlert
                      className="w-4 h-4 text-red-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">
                        Document editing disabled ({safetyCheck.documentClass.replace('_', ' ')})
                      </p>
                      <p className="mt-1 leading-relaxed">{safetyCheck.reason}</p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: "Give it the right words." */}
          <div className="lg:col-span-5 p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 w-7 h-7 rounded-md border border-[#E4E4DC] bg-[#F7F7F4] flex items-center justify-center font-mono text-xs text-[#6B6D66] tabular-nums shrink-0">
                    02
                  </span>
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#1B1C19]">
                      Give it the right words.
                    </h2>
                    <p className="text-xs text-[#74766E] mt-0.5">
                      Same design. A fresh little detail.
                    </p>
                  </div>
                </div>
              </div>

              {uploadedImage && (
                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E6E6DE] bg-[#FBFBFA] px-2.5 py-1.5">
                    <label
                      htmlFor="text-language-select"
                      className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#474942] shrink-0"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#557C2B]" aria-hidden="true" />
                      Image language
                    </label>
                    <select
                      id="text-language-select"
                      value={textLanguage}
                      onChange={(e) => {
                        const nextLang = e.target.value as OcrLanguageId;
                        setTextLanguage(nextLang);
                        if (selections.length > 0) {
                          void handleAnalyzeSelections(undefined, nextLang);
                        }
                      }}
                      className="max-w-[205px] rounded-md border border-[#DCDCD3] bg-white px-2 py-1 text-xs text-[#1B1C19] focus:border-[#557C2B] focus:outline-none"
                    >
                      {OCR_LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div
                    role="tablist"
                    aria-label="Editing mode"
                    className="grid grid-cols-2 gap-1 p-1 bg-[#EEEEE9] rounded-lg"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={editMode === 'boxes'}
                      onClick={() => setEditMode('boxes')}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        editMode === 'boxes'
                          ? 'bg-white text-[#1B1C19] shadow-2xs'
                          : 'text-[#6B6D66] hover:text-[#1B1C19]'
                      }`}
                    >
                      Selected boxes ({selections.length})
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={editMode === 'instruction'}
                      onClick={() => setEditMode('instruction')}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        editMode === 'instruction'
                          ? 'bg-white text-[#1B1C19] shadow-2xs'
                          : 'text-[#6B6D66] hover:text-[#1B1C19]'
                      }`}
                    >
                      Describe edit
                    </button>
                  </div>
                </div>
              )}

              {editMode === 'instruction' || !uploadedImage ? (
                <div className="mt-4">
                  <div className="rounded-xl border border-[#E6E6DE] bg-[#FBFBFA] p-4">
                    <label
                      htmlFor="hero-describe-edit"
                      className="block text-xs font-medium text-[#3A3C36]"
                    >
                      Describe your edit
                    </label>
                    <textarea
                      id="hero-describe-edit"
                      dir="auto"
                      rows={4}
                      value={instructionText}
                      onChange={(e) => setInstructionText(e.target.value)}
                      placeholder='e.g. Ganti "PROMO" menjadi "DISKON 50%" or Change "AUTUMN" to "WINTER"'
                      className="mt-2 w-full rounded-lg border border-[#DCDCD3] bg-white px-3 py-2.5 text-sm text-[#1B1C19] placeholder:text-[#9A9C93] focus:border-[#557C2B] focus:outline-none resize-none"
                    />
                    <p className="mt-3 text-center text-[11px] leading-relaxed text-[#7A7C73]">
                      Works across Indonesian, English, Japanese, Chinese, Korean, Arabic, Thai, Vietnamese &amp; more. Draw a box to keep pixels outside it unchanged.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-3 max-h-[380px] overflow-y-auto pr-0.5">
                  {selections.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-[#D6D6CE] bg-[#FBFBFA] p-5 text-center">
                      <p className="text-sm font-medium text-[#1B1C19]">
                        Draw a box on the image
                      </p>
                      <p className="mt-1 text-xs text-[#74766E]">
                        Drag across any headline, date, or price on the left, or click &ldquo;+ Add box&rdquo;. OCR reads the existing words automatically.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-[#6B6D66]">
                          Up to {MAX_SELECTIONS} text regions
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleAnalyzeSelections()}
                          disabled={isAnalyzingFonts}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4D7529] hover:text-[#335118] cursor-pointer disabled:opacity-50"
                        >
                          {isAnalyzingFonts ? (
                            <Loader2
                              className="w-3.5 h-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <ScanText className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {isAnalyzingFonts ? 'Detecting fonts...' : 'Detect all fonts'}
                        </button>
                      </div>

                      {selections.map((sel, idx) => (
                        <SelectionCard
                          key={sel.id}
                          index={idx}
                          selection={sel}
                          isActive={sel.id === activeSelectionId}
                          onActivate={() => setActiveSelectionId(sel.id)}
                          onDelete={() => handleDeleteSelection(sel.id)}
                          onChangeReplacement={(text) =>
                            setSelections((prev) =>
                              prev.map((item) =>
                                item.id === sel.id
                                  ? { ...item, replacementText: text }
                                  : item
                              )
                            )
                          }
                          onChangeCoord={(field, value) =>
                            handleCoordInputChange(sel.id, field, value)
                          }
                          onOverrideFont={(fontFamily) =>
                            setSelections((prev) =>
                              prev.map((item) =>
                                item.id === sel.id
                                  ? { ...item, overrideFontFamily: fontFamily }
                                  : item
                              )
                            )
                          }
                          onOverrideStyle={(weight, italic) =>
                            setSelections((prev) =>
                              prev.map((item) =>
                                item.id === sel.id
                                  ? {
                                      ...item,
                                      overrideWeight: weight,
                                      overrideItalic: italic,
                                    }
                                  : item
                              )
                            )
                          }
                          onOverrideTextColor={(hex) =>
                            setSelections((prev) =>
                              prev.map((item) =>
                                item.id === sel.id
                                  ? { ...item, overrideTextColorHex: hex }
                                  : item
                              )
                            )
                          }
                          onAnalyzeSingle={() =>
                            void handleAnalyzeSelections([sel.id])
                          }
                          isAnalyzing={isAnalyzingFonts}
                        />
                      ))}
                    </>
                  )}
                </div>
              )}

              {collisionAlert && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-semibold">Text exceeds available space</p>
                      <p className="mt-1 leading-relaxed">
                        {collisionAlert.message}
                      </p>
                      {collisionAlert.suggestedShortText && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelections((prev) =>
                              prev.map((item) =>
                                item.id === collisionAlert.selectionId
                                  ? {
                                      ...item,
                                      replacementText:
                                        collisionAlert.suggestedShortText ??
                                        item.replacementText,
                                    }
                                  : item
                              )
                            );
                            setCollisionAlert(null);
                          }}
                          className="mt-2 px-2.5 py-1 rounded bg-amber-900 text-white font-medium hover:bg-amber-950 cursor-pointer"
                        >
                          Use shorter text: &ldquo;{collisionAlert.suggestedShortText}&rdquo;
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {refundNotice && (
                <div
                  role="status"
                  className="mt-4 rounded-xl border border-[#C3DBA0] bg-[#F1F6E9] p-3.5 text-xs text-[#2D4418]"
                >
                  {refundNotice}
                </div>
              )}
            </div>

            <div>
              {uploadedImage && !editedResult && (
                <div className="mb-3 grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-mono uppercase tracking-wider text-[#7A7C73] mb-1">
                      Output size
                    </label>
                    <select
                      aria-label="Target output resolution"
                      value={exportResolution}
                      onChange={(e) =>
                        setExportResolution(e.target.value as ExportResolution)
                      }
                      className="w-full rounded-lg border border-[#DCDCD3] bg-[#FBFBFA] px-2.5 py-1.5 text-xs text-[#1B1C19]"
                    >
                      {RESOLUTION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.id === '4k'
                            ? `${opt.label} · ${fourKCost} cr`
                            : opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono uppercase tracking-wider text-[#7A7C73] mb-1">
                      Format
                    </label>
                    <select
                      aria-label="Target file format"
                      value={exportFormat}
                      onChange={(e) =>
                        setExportFormat(e.target.value as ExportFormat)
                      }
                      className="w-full rounded-lg border border-[#DCDCD3] bg-[#FBFBFA] px-2.5 py-1.5 text-xs text-[#1B1C19]"
                    >
                      {FORMAT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {isEditingImage && (
                <div
                  role="status"
                  className="mb-3 flex items-center gap-2 rounded-lg border border-[#D4E3BD] bg-[#F1F6E9] px-3 py-2.5 text-xs font-medium text-[#3D4B2B]"
                >
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    Editing your image... Matching the lettering. Keeping the rest.
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={isEditingImage || !canEditDocument}
                onClick={() => void handleRunEdit()}
                className={`w-full px-5 py-3 text-sm font-medium rounded-lg flex items-center justify-between transition-colors cursor-pointer min-h-[46px] disabled:opacity-50 disabled:cursor-not-allowed ${
                  uploadedImage && canEditDocument
                    ? 'bg-[#1B1C19] text-white hover:bg-[#30322C]'
                    : 'bg-[#8F918A] text-white hover:bg-[#7A7C75]'
                }`}
              >
                <span>
                  {!canEditDocument
                    ? 'Editing disabled for this document'
                    : 'Edit text'}
                </span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </button>

              <p className="mt-2.5 text-center text-xs text-[#7A7C73] font-mono tabular-nums">
                {activeCreditCost} credits per edit - {creditsAvailable} available
              </p>
            </div>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-left text-sm text-red-800"
          >
            <AlertCircle
              className="w-4 h-4 text-red-600 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Stage 5: Recent Images (last 6 AI-generated results) */}
        <div className="mt-6 rounded-2xl border border-[#E4E4DC] bg-white p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#1B1C19]">
                Recent images
              </h3>
              <p className="mt-0.5 text-xs text-[#7A7C73]">
                AI-generated results only · last 6 images{' '}
                {authUser ? 'saved to your account' : 'in this session'}. Uploads are never published.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs text-[#8E9088] whitespace-nowrap font-mono tabular-nums">
                {displayedRecentImages.length}/6 saved
              </span>
              {displayedRecentImages.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearRecent()}
                  className="text-xs font-medium text-[#5E6059] hover:text-[#1B1C19] underline underline-offset-4 cursor-pointer"
                >
                  Clear recent images
                </button>
              )}
            </div>
          </div>

          {displayedRecentImages.length > 0 && (
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {displayedRecentImages.map((item) => (
                <div
                  key={item.id}
                  className="group rounded-xl border border-[#E6E6DF] bg-[#F7F7F4] overflow-hidden flex flex-col"
                >
                  <div className="aspect-[4/3] bg-[#EEEEE9] overflow-hidden">
                    <img
                      src={item.imageDataUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-2 flex items-center justify-between gap-1.5">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-[#1B1C19] truncate">
                        {item.title}
                      </p>
                      <p className="text-[10px] font-mono text-[#74766E] uppercase">
                        {item.resolution} · {item.format}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Download ${item.title}`}
                      onClick={() =>
                        triggerDownload(
                          item.imageDataUrl,
                          `textswap-${item.id}.${item.format === 'jpeg' ? 'jpg' : item.format}`
                        )
                      }
                      className="p-1.5 rounded bg-white border border-[#DCDCD3] text-[#1B1C19] hover:bg-[#E3F0CE] cursor-pointer shrink-0"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
