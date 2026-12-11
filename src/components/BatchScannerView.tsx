import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronRight,
  Cloud,
  Crosshair,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  ScanLine,
  Search,
  ShieldAlert,
  Sparkles,
  Upload,
  ZoomIn,
} from 'lucide-react';
import {
  COIN_SERIES_LIST,
  COIN_SERIES_MAP,
  SPECIMEN_PRESETS,
} from '../data/numismaticCatalog';
import type {
  ArchiveBatch,
  CoinRecord,
  CoinSeriesId,
  ContactMarksRating,
  LusterRating,
  MintMarkCode,
  OpticalAnalysisResult,
  SpecimenPreset,
  StrikeRating,
  TriageStatus,
  VaultCollection,
  VaultProfile,
} from '../types/coin';
import {
  evaluateCoinValuation,
  formatCurrency,
  formatDateMint,
  formatPriceRange,
  getPossibleDieVarieties,
} from '../utils/numismatics';
import { getBatchHierarchyPath } from '../utils/vaultHierarchy';

interface BatchScannerViewProps {
  profiles: VaultProfile[];
  collections: VaultCollection[];
  batches: ArchiveBatch[];
  activeBatchId: string;
  onSelectBatch: (batchId: string) => void;
  onCreateBatch: (
    profileId: string,
    collectionId: string,
    name: string,
    locationNote: string,
    defaultSeries: CoinSeriesId
  ) => void;
  onQuickStartVault: () => string;
  onLogCoin: (coin: Omit<CoinRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => void;
  onUndoLastLog: () => void;
  canUndo: boolean;
  sessionLoggedCount: number;
  lastLoggedLabel: string | null;
  cloudUserLabel: string | null;
  isSyncingCloud: boolean;
  onSignInCloud: () => void;
  onOpenSummary: () => void;
  defaultRollQty?: number;
  prefillTarget?: {
    series: CoinSeriesId;
    year?: number;
    mintMark?: MintMarkCode;
    varietyCode?: string;
  } | null;
  onConsumePrefillTarget?: () => void;
  onSmartMatchImage?: (imageUrl: string, label: string) => void;
}

type CaptureMode = 'specimens' | 'camera' | 'upload';

const LUSTER_OPTIONS: Array<{ id: LusterRating; label: string; hint: string }> = [
  { id: 'cleaned', label: 'Cleaned / Hairlined', hint: 'Harsh shine or wipe lines' },
  { id: 'satin', label: 'Satin Frost', hint: 'Original matte mint skin' },
  { id: 'blazing', label: 'Blazing Cartwheel', hint: 'Spinning pinwheel sheen' },
];

const MARKS_OPTIONS: Array<{ id: ContactMarksRating; label: string; hint: string }> = [
  { id: 'heavy', label: 'Heavy Bag Marks', hint: 'Obvious chatter on cheek' },
  { id: 'light', label: 'Light Ticks', hint: 'Scattered minor marks' },
  { id: 'clean', label: 'Clean Fields', hint: 'Virtually mark-free cheek' },
];

const STRIKE_OPTIONS: Array<{ id: StrikeRating; label: string; hint: string }> = [
  { id: 'soft', label: 'Soft', hint: 'Flat high-point detail' },
  { id: 'average', label: 'Average', hint: 'Clear standard relief' },
  { id: 'sharp', label: 'Razor Sharp', hint: 'Full hair, feathers & bands' },
];

export function BatchScannerView({
  profiles,
  collections,
  batches,
  activeBatchId,
  onSelectBatch,
  onCreateBatch,
  onQuickStartVault,
  onLogCoin,
  onUndoLastLog,
  canUndo,
  sessionLoggedCount,
  lastLoggedLabel,
  cloudUserLabel,
  isSyncingCloud,
  onSignInCloud,
  onOpenSummary,
  defaultRollQty = 20,
  prefillTarget,
  onConsumePrefillTarget,
  onSmartMatchImage,
}: BatchScannerViewProps) {
  const [captureMode, setCaptureMode] = useState<CaptureMode>('specimens');
  const [selectedSpecimenId, setSelectedSpecimenId] = useState<string>(SPECIMEN_PRESETS[0].id);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const [showMacroLoupe, setShowMacroLoupe] = useState<boolean>(true);
  const [showReticle, setShowReticle] = useState<boolean>(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState<boolean>(false);

  const [series, setSeries] = useState<CoinSeriesId>('morgan_dollar');
  const [year, setYear] = useState<number>(1921);
  const [mintMark, setMintMark] = useState<MintMarkCode>('P');
  const [varietyCode, setVarietyCode] = useState<string>('');
  const [luster, setLuster] = useState<LusterRating>('satin');
  const [contactMarks, setContactMarks] = useState<ContactMarksRating>('light');
  const [strike, setStrike] = useState<StrikeRating>('average');
  const [quantity, setQuantity] = useState<number>(1);
  const [notes, setNotes] = useState<string>('');

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [opticalGuidance, setOpticalGuidance] = useState<string>(
    SPECIMEN_PRESETS[0].opticalGuidance
  );
  const [visualObservations, setVisualObservations] = useState<string[]>(
    SPECIMEN_PRESETS[0].visualObservations
  );
  const [analysisConfidence, setAnalysisConfidence] = useState<'high' | 'medium' | 'low' | null>(
    null
  );

  const [showNewBatchForm, setShowNewBatchForm] = useState<boolean>(false);
  const [newBatchName, setNewBatchName] = useState<string>('');
  const [newBatchNote, setNewBatchNote] = useState<string>('');

  const spec = COIN_SERIES_MAP[series];

  const activeDisplayImage = useMemo(() => {
    if (captureMode === 'upload' && uploadedImageUrl) return uploadedImageUrl;
    const preset = SPECIMEN_PRESETS.find((s) => s.id === selectedSpecimenId);
    return preset?.imageUrl ?? SPECIMEN_PRESETS[0].imageUrl;
  }, [captureMode, uploadedImageUrl, selectedSpecimenId]);

  const valuation = useMemo(
    () =>
      evaluateCoinValuation({
        series,
        year,
        mintMark,
        varietyCode,
        luster,
        contactMarks,
        strike,
      }),
    [series, year, mintMark, varietyCode, luster, contactMarks, strike]
  );

  const possibleDieVarieties = useMemo(
    () => getPossibleDieVarieties(series, year, mintMark),
    [series, year, mintMark]
  );

  useEffect(() => {
    if (!prefillTarget) return;
    setSeries(prefillTarget.series);
    if (prefillTarget.year) setYear(prefillTarget.year);
    if (prefillTarget.mintMark) setMintMark(prefillTarget.mintMark);
    setVarietyCode(prefillTarget.varietyCode ?? '');
    const matchingPreset = SPECIMEN_PRESETS.find((p) => p.series === prefillTarget.series);
    if (matchingPreset) {
      setCaptureMode('specimens');
      setSelectedSpecimenId(matchingPreset.id);
    }
    const targetSpec = COIN_SERIES_MAP[prefillTarget.series];
    if (targetSpec) {
      setOpticalGuidance(
        `Loaded from Smart Match: inspect ${targetSpec.mintMarkTarget.clockPosition} — ${targetSpec.mintMarkTarget.landmark}.`
      );
    }
    onConsumePrefillTarget?.();
  }, [prefillTarget, onConsumePrefillTarget]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  useEffect(() => {
    if (captureMode !== 'camera') {
      stopCamera();
      return;
    }

    let cancelled = false;
    setCameraError(null);

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Live camera streaming is unavailable in this browser. Use Upload or select a Calibration Coin below.'
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            'Camera permission was not granted or no rear camera was detected. Snap a photo with Upload or test with Calibration Coins.'
          );
        }
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [captureMode, stopCamera]);

  const applySpecimenPreset = useCallback((preset: SpecimenPreset) => {
    setCaptureMode('specimens');
    setSelectedSpecimenId(preset.id);
    setSeries(preset.series);
    setYear(preset.year);
    setMintMark(preset.mintMark);
    setVarietyCode(preset.varietyCode);
    setLuster(preset.luster);
    setContactMarks(preset.contactMarks);
    setStrike(preset.strike);
    setQuantity(1);
    setOpticalGuidance(preset.opticalGuidance);
    setVisualObservations(preset.visualObservations);
    setAnalysisConfidence(null);
    setAnalysisError(null);
  }, []);

  const handleSeriesChange = (nextSeries: CoinSeriesId) => {
    const nextSpec = COIN_SERIES_MAP[nextSeries];
    setSeries(nextSeries);
    setVarietyCode('');
    if (year < nextSpec.startYear || year > nextSpec.endYear) {
      setYear(Math.min(nextSpec.endYear, Math.max(nextSpec.startYear, 1921)));
    }
    if (!nextSpec.mintMarks.includes(mintMark) && mintMark !== 'UNKNOWN') {
      setMintMark('P');
    }
    setOpticalGuidance(
      `Align coin within the ${nextSpec.diameterMm}mm ring. Check ${nextSpec.mintMarkTarget.clockPosition}: ${nextSpec.mintMarkTarget.landmark}.`
    );
  };

  const captureCurrentFrameBase64 = async (): Promise<{ base64: string; mimeType: string } | null> => {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 768;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    if (captureMode === 'camera' && videoRef.current && cameraReady) {
      const video = videoRef.current;
      const size = Math.min(video.videoWidth, video.videoHeight) || 768;
      const sx = (video.videoWidth - size) / 2;
      const sy = (video.videoHeight - size) / 2;
      ctx.drawImage(video, sx, sy, size, size, 0, 0, 768, 768);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
      setUploadedImageUrl(dataUrl);
      return { base64: dataUrl, mimeType: 'image/jpeg' };
    }

    if (captureMode === 'upload' && uploadedImageUrl) {
      return { base64: uploadedImageUrl, mimeType: 'image/jpeg' };
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not load optical image for analysis.'));
      img.src = activeDisplayImage;
    });
    ctx.drawImage(img, 0, 0, 768, 768);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    return { base64: dataUrl, mimeType: 'image/jpeg' };
  };

  const runOpticalAiAnalysis = async () => {
    setIsAnalyzing(true);
    setAnalysisError(null);
    try {
      const frame = await captureCurrentFrameBase64();
      if (!frame) {
        throw new Error('No optical frame available to analyze.');
      }

      const res = await fetch('/api/analyze-coin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: frame.base64,
          mimeType: frame.mimeType,
          hintSeries: series,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Optical analysis request failed.');
      }

      const result = data as OpticalAnalysisResult;
      setSeries(result.series);
      if (result.year) setYear(result.year);
      setMintMark(result.mintMark);
      setVarietyCode(result.suggestedVarietyCode || '');
      setLuster(result.luster);
      setContactMarks(result.contactMarks);
      setStrike(result.strike);
      setOpticalGuidance(result.opticalGuidance);
      setVisualObservations(result.visualObservations);
      setAnalysisConfidence(result.confidence);
    } catch (err: unknown) {
      setAnalysisError(err instanceof Error ? err.message : 'Optical analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedImageUrl(reader.result);
        setCaptureMode('upload');
        setAnalysisError(null);
        setOpticalGuidance(
          'Photo loaded into calibrated reticle. Tap “Identify with Optical AI” or confirm date and mint mark manually.'
        );
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const activeBatch = batches.find((b) => b.id === activeBatchId) ?? batches[0] ?? null;
  const activeHierarchy = useMemo(
    () =>
      activeBatch
        ? getBatchHierarchyPath(activeBatch.id, profiles, collections, batches)
        : { profile: profiles[0] ?? null, collection: collections[0] ?? null, batch: null, breadcrumb: 'No box selected' },
    [activeBatch, profiles, collections, batches]
  );

  const selectedProfileId = activeHierarchy.profile?.id ?? profiles[0]?.id ?? '';
  const profileCollections = useMemo(
    () => collections.filter((c) => c.profileId === selectedProfileId),
    [collections, selectedProfileId]
  );
  const selectedCollectionId =
    activeHierarchy.collection?.id ?? profileCollections[0]?.id ?? '';
  const collectionBatches = useMemo(
    () => batches.filter((b) => b.collectionId === selectedCollectionId),
    [batches, selectedCollectionId]
  );

  const submitCurrentCoin = useCallback(
    (overrideTriage?: TriageStatus) => {
      const clampedYear = Math.max(spec.startYear, Math.min(spec.endYear, Math.round(year || spec.startYear)));
      const clampedQty = Math.max(1, Math.min(5000, Math.round(quantity || 1)));
      const finalTriage: TriageStatus = overrideTriage ?? valuation.recommendedTriage;
      const targetBatchId = activeBatch?.id || onQuickStartVault();

      onLogCoin({
        batchId: targetBatchId,
        series,
        year: clampedYear,
        mintMark,
        varietyCode: valuation.sleeperMatch?.code ?? varietyCode,
        varietyName: valuation.sleeperMatch?.title ?? '',
        isSleeper: valuation.isSleeper,
        triageStatus: finalTriage,
        luster,
        contactMarks,
        strike,
        gradeBand: valuation.gradeBand,
        lowEstimate: valuation.lowEstimate,
        highEstimate: valuation.highEstimate,
        meltFloor: valuation.meltFloor,
        quantity: clampedQty,
        notes: notes.trim(),
        isDemo: false,
        localImageUrl: captureMode === 'upload' && uploadedImageUrl ? uploadedImageUrl : activeDisplayImage,
      });

      setQuantity(1);
      setNotes('');
    },
    [
      spec,
      year,
      quantity,
      valuation,
      onLogCoin,
      activeBatch,
      onQuickStartVault,
      series,
      mintMark,
      varietyCode,
      luster,
      contactMarks,
      strike,
      notes,
      captureMode,
      uploadedImageUrl,
      activeDisplayImage,
    ]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        submitCurrentCoin();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [submitCurrentCoin]);

  const handleProfileSelect = (nextProfileId: string) => {
    const nextColls = collections.filter((c) => c.profileId === nextProfileId);
    const firstBatch = batches.find(
      (b) => b.profileId === nextProfileId && (nextColls.length === 0 || b.collectionId === nextColls[0].id)
    ) ?? batches.find((b) => b.profileId === nextProfileId);
    if (firstBatch) onSelectBatch(firstBatch.id);
  };

  const handleCollectionSelect = (nextCollectionId: string) => {
    const firstBatch = batches.find((b) => b.collectionId === nextCollectionId);
    if (firstBatch) onSelectBatch(firstBatch.id);
  };

  const handleCreateBatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newBatchName.trim();
    if (!trimmed) return;
    if (!selectedProfileId || !selectedCollectionId) {
      onQuickStartVault();
      setShowNewBatchForm(false);
      return;
    }
    onCreateBatch(selectedProfileId, selectedCollectionId, trimmed, newBatchNote.trim(), series);
    setNewBatchName('');
    setNewBatchNote('');
    setShowNewBatchForm(false);
  };

  return (
    <div className="space-y-5">
      {/* Operational Hierarchy Bar: Profile › Collection › Box */}
      <section
        aria-label="Active vault hierarchy controls"
        className="pixel-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3"
      >
        {batches.length === 0 ? (
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="text-xs sm:text-sm text-[#CBD5E1]">
              Vault is clean — create your first box or log a coin to start automatically.
            </span>
            <button
              type="button"
              onClick={() => onQuickStartVault()}
              className="pixel-btn-amber min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 font-display text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              Create Starter Vault
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <select
              aria-label="Active vault profile"
              value={selectedProfileId}
              onChange={(e) => handleProfileSelect(e.target.value)}
              className="min-h-[36px] max-w-[165px] truncate text-xs sm:text-sm font-semibold text-[#7DD3FC] pixel-inset px-2.5 py-1"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <ChevronRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />

            <select
              aria-label="Active collection"
              value={selectedCollectionId}
              onChange={(e) => handleCollectionSelect(e.target.value)}
              className="min-h-[36px] max-w-[175px] truncate text-xs sm:text-sm font-medium text-[#E2E8F0] pixel-inset px-2.5 py-1"
            >
              {profileCollections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <ChevronRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />

            <select
              id="active-batch-select"
              aria-label="Active box or roll"
              value={activeBatch?.id ?? ''}
              onChange={(e) => onSelectBatch(e.target.value)}
              className="min-h-[36px] max-w-[230px] truncate text-xs sm:text-sm font-semibold text-[#FBBF24] pixel-inset px-2.5 py-1"
            >
              {(collectionBatches.length > 0 ? collectionBatches : batches).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowNewBatchForm((prev) => !prev)}
              className="pixel-btn-ghost min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-[#FBBF24] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              New Box
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#94A3B8]">
          <span className="font-mono tabular-nums">
            Session Logged: <strong className="text-[#34D399]">{sessionLoggedCount}</strong>
          </span>
          <span aria-hidden="true" className="text-[#334155]">
            ·
          </span>
          {cloudUserLabel ? (
            <button
              type="button"
              onClick={onOpenSummary}
              className="inline-flex items-center gap-1.5 font-semibold text-[#34D399] hover:underline whitespace-nowrap cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              {isSyncingCloud ? 'Syncing Cloud...' : `Synced · ${cloudUserLabel}`}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignInCloud}
              className="inline-flex items-center gap-1.5 font-semibold text-[#38BDF8] hover:underline whitespace-nowrap cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              Sign in to Sync Devices
            </button>
          )}
        </div>
      </section>

      {/* Inline New Batch Box Form */}
      {showNewBatchForm && (
        <form
          onSubmit={handleCreateBatchSubmit}
          className="pixel-panel p-4 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
        >
          <div className="flex-1">
            <label htmlFor="new-batch-name" className="block text-xs font-medium text-[#94A3B8] mb-1">
              Box or Roll Name (in {activeHierarchy.collection?.name ?? 'Collection'})
            </label>
            <input
              id="new-batch-name"
              type="text"
              required
              maxLength={80}
              placeholder="e.g., Tin #2 — 1940s Half Dollar Tube"
              value={newBatchName}
              onChange={(e) => setNewBatchName(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] pixel-inset"
            />
          </div>
          <div className="flex-1">
            <label htmlFor="new-batch-note" className="block text-xs font-medium text-[#94A3B8] mb-1">
              Provenance / Storage Note
            </label>
            <input
              id="new-batch-note"
              type="text"
              maxLength={200}
              placeholder="e.g., Bank paper wrapper marked 'Unc 1943'"
              value={newBatchNote}
              onChange={(e) => setNewBatchNote(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] pixel-inset"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="pixel-btn-amber min-h-[40px] px-4 py-2 font-display text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Create Box
            </button>
            <button
              type="button"
              onClick={() => setShowNewBatchForm(false)}
              className="pixel-btn-ghost min-h-[40px] px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Confirmation Bar with 1-Tap Undo */}
      {lastLoggedLabel && (
        <div
          role="status"
          className="bg-[#0D1F18] border-2 border-[#34D399]/60 shadow-[3px_3px_0px_0px_#05070B] px-4 py-2.5 flex items-center justify-between gap-3 text-sm"
        >
          <div className="flex items-center gap-2 text-[#34D399] min-w-0">
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              Logged <strong className="font-semibold text-[#F1F5F9]">{lastLoggedLabel}</strong> into{' '}
              {activeHierarchy.breadcrumb}
            </span>
          </div>
          {canUndo && (
            <button
              type="button"
              onClick={onUndoLastLog}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#FBBF24] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Undo
            </button>
          )}
        </div>
      )}

      {/* Main 2-Column Retro-Futurist Optical Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 cols): CRT Optical Loupe & Camera Bench */}
        <section
          aria-label="Optical coin viewfinder"
          className="lg:col-span-7 pixel-panel overflow-hidden"
        >
          {/* Mode Switcher Bar */}
          <div className="px-4 py-3 border-b-2 border-[#2A3548] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[#0F141E]">
            <div
              role="tablist"
              aria-label="Optical input source"
              className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-[#090C12] border-2 border-[#232E40]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={captureMode === 'specimens'}
                onClick={() => setCaptureMode('specimens')}
                className={`min-h-[36px] px-2.5 sm:px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  captureMode === 'specimens'
                    ? 'bg-[#F59E0B] text-[#0B0E14]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                Specimens
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={captureMode === 'camera'}
                onClick={() => setCaptureMode('camera')}
                className={`min-h-[36px] px-2.5 sm:px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  captureMode === 'camera'
                    ? 'bg-[#F59E0B] text-[#0B0E14]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                Camera
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={captureMode === 'upload'}
                onClick={() => fileInputRef.current?.click()}
                className={`min-h-[36px] px-2.5 sm:px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  captureMode === 'upload'
                    ? 'bg-[#F59E0B] text-[#0B0E14]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                Upload
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                aria-label="Upload coin photograph"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowReticle((v) => !v)}
                aria-pressed={showReticle}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold border-2 transition-colors whitespace-nowrap cursor-pointer ${
                  showReticle
                    ? 'border-[#38BDF8] bg-[#38BDF8]/12 text-[#7DD3FC]'
                    : 'border-[#2A3548] bg-[#131924] text-[#94A3B8]'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                Reticle
              </button>
              <button
                type="button"
                onClick={() => setShowMacroLoupe((v) => !v)}
                aria-pressed={showMacroLoupe}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold border-2 transition-colors whitespace-nowrap cursor-pointer ${
                  showMacroLoupe
                    ? 'border-[#F59E0B] bg-[#F59E0B]/12 text-[#FDE68A]'
                    : 'border-[#2A3548] bg-[#131924] text-[#94A3B8]'
                }`}
              >
                <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                2.5× Mint Loupe
              </button>
            </div>
          </div>

          {/* CRT Optical Stage */}
          <div className="relative bg-[#070A0F] aspect-square sm:aspect-[16/11] lg:aspect-auto lg:h-[410px] w-full overflow-hidden select-none">
            {captureMode === 'camera' ? (
              cameraError ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-[#F1F5F9] space-y-4">
                  <Camera className="w-10 h-10 text-[#38BDF8]" aria-hidden="true" />
                  <div className="max-w-sm space-y-1.5">
                    <p className="font-display text-sm font-bold text-[#FBBF24]">
                      Rear Camera Unavailable Here
                    </p>
                    <p className="text-xs text-[#A8B5C8] leading-relaxed">{cameraError}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="pixel-btn-amber min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      Snap / Upload Photo
                    </button>
                    <button
                      type="button"
                      onClick={() => setCaptureMode('specimens')}
                      className="pixel-btn-ghost min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      Use Calibration Coins
                    </button>
                  </div>
                </div>
              ) : (
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  style={{ transform: `scale(${zoomLevel})` }}
                  className="w-full h-full object-cover transition-transform duration-150"
                />
              )
            ) : (
              <img
                src={activeDisplayImage}
                alt={`${spec.name} optical inspection view`}
                referrerPolicy="no-referrer"
                style={{ transform: `scale(${zoomLevel})` }}
                className="w-full h-full object-contain transition-transform duration-150"
              />
            )}

            {/* Subtle CRT Scanlines */}
            <div className="pointer-events-none absolute inset-0 crt-scanlines opacity-55" />

            {/* Crisp Pixel Corner Brackets */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 w-4 h-4 border-t-2 border-l-2 border-[#38BDF8]/70" />
            <div className="pointer-events-none absolute top-2.5 right-2.5 w-4 h-4 border-t-2 border-r-2 border-[#38BDF8]/70" />
            <div className="pointer-events-none absolute bottom-2.5 left-2.5 w-4 h-4 border-b-2 border-l-2 border-[#38BDF8]/70" />
            <div className="pointer-events-none absolute bottom-2.5 right-2.5 w-4 h-4 border-b-2 border-r-2 border-[#38BDF8]/70" />

            {/* Calibrated Millimeter Reticle & Mint-Mark Target Crosshair */}
            {showReticle && (!cameraError || captureMode !== 'camera') && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative h-[78%] aspect-square">
                  <svg
                    viewBox="0 0 100 100"
                    className="w-full h-full overflow-visible"
                    aria-hidden="true"
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r="46"
                      fill="none"
                      stroke="rgba(56, 189, 248, 0.55)"
                      strokeWidth="0.7"
                      strokeDasharray="3 2"
                    />
                    <line x1="50" y1="0" x2="50" y2="6" stroke="#38BDF8" strokeWidth="1" />
                    <line x1="50" y1="94" x2="50" y2="100" stroke="#38BDF8" strokeWidth="1" />
                    <line x1="0" y1="50" x2="6" y2="50" stroke="#38BDF8" strokeWidth="1" />
                    <line x1="94" y1="50" x2="100" y2="50" stroke="#38BDF8" strokeWidth="1" />

                    {/* Highlighted Mint Mark Pixel Target Box */}
                    <rect
                      x={spec.mintMarkTarget.reticleX - 8}
                      y={spec.mintMarkTarget.reticleY - 8}
                      width="16"
                      height="16"
                      fill="rgba(245, 158, 11, 0.18)"
                      stroke="#FBBF24"
                      strokeWidth="1.2"
                      shapeRendering="crispEdges"
                    />
                    <line
                      x1={spec.mintMarkTarget.reticleX - 12}
                      y1={spec.mintMarkTarget.reticleY}
                      x2={spec.mintMarkTarget.reticleX - 5}
                      y2={spec.mintMarkTarget.reticleY}
                      stroke="#FBBF24"
                      strokeWidth="0.9"
                    />
                    <line
                      x1={spec.mintMarkTarget.reticleX + 5}
                      y1={spec.mintMarkTarget.reticleY}
                      x2={spec.mintMarkTarget.reticleX + 12}
                      y2={spec.mintMarkTarget.reticleY}
                      stroke="#FBBF24"
                      strokeWidth="0.9"
                    />
                  </svg>
                </div>
              </div>
            )}

            {/* Top-left Measured Scrim Caption */}
            <div className="pointer-events-none absolute top-4 left-4 bg-[#070A0F]/90 border-2 border-[#2A3548] px-3 py-1.5 text-[#F1F5F9]">
              <div className="text-xs font-semibold tracking-wide">
                {spec.shortName} · <span className="font-mono tabular-nums text-[#7DD3FC]">{spec.diameterMm} mm</span>
              </div>
              <div className="text-[11px] font-mono text-[#FBBF24] mt-0.5">
                Target: {spec.mintMarkTarget.clockPosition}
              </div>
            </div>

            {/* 2.5× Square Pixel-Bevel Mint-Mark Macro Loupe Inset */}
            {showMacroLoupe && captureMode !== 'camera' && (
              <div
                aria-label="2.5x magnified mint mark target loupe"
                className="absolute bottom-4 right-4 w-28 h-28 sm:w-36 sm:h-36 border-2 border-[#F59E0B] bg-[#070A0F] overflow-hidden shadow-[4px_4px_0px_0px_#05070B]"
              >
                <div
                  className="w-full h-full bg-no-repeat"
                  style={{
                    backgroundImage: `url(${activeDisplayImage})`,
                    backgroundSize: '310%',
                    backgroundPosition: `${spec.mintMarkTarget.reticleX}% ${spec.mintMarkTarget.reticleY}%`,
                  }}
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="w-7 h-7 border-2 border-[#FBBF24]/90" />
                </div>
                <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#070A0F]/90 border-t border-[#F59E0B]/60 py-1 text-center">
                  <span className="font-display text-[9px] text-[#FBBF24] tracking-wider">
                    2.5× LOUPE
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Optical Controls & AI Analysis Trigger */}
          <div className="p-4 border-t-2 border-[#2A3548] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-1 min-w-[180px]">
                <label htmlFor="optical-zoom-slider" className="text-xs font-semibold text-[#94A3B8] whitespace-nowrap">
                  Optical Zoom
                </label>
                <input
                  id="optical-zoom-slider"
                  type="range"
                  min={1}
                  max={2.6}
                  step={0.1}
                  value={zoomLevel}
                  onChange={(e) => setZoomLevel(Number(e.target.value))}
                  className="w-full max-w-[160px] accent-[#F59E0B]"
                />
                <span className="text-xs font-mono tabular-nums text-[#FBBF24] w-10">
                  {zoomLevel.toFixed(1)}×
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {onSmartMatchImage && (
                  <button
                    type="button"
                    onClick={() =>
                      onSmartMatchImage(
                        activeDisplayImage,
                        `${formatDateMint(year, mintMark)} ${spec.shortName}`
                      )
                    }
                    className="pixel-btn-ghost min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#7DD3FC] whitespace-nowrap cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    Match Similar
                  </button>
                )}

                <button
                  type="button"
                  onClick={runOpticalAiAnalysis}
                  disabled={isAnalyzing}
                  className="pixel-btn-amber min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 font-display text-[11px] sm:text-xs font-bold disabled:opacity-60 whitespace-nowrap cursor-pointer"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Inspecting...
                    </>
                  ) : (
                    <>
                      <ScanLine className="w-4 h-4" aria-hidden="true" />
                      Identify with Optical AI
                    </>
                  )}
                </button>
              </div>
            </div>

            {analysisError && (
              <div
                role="alert"
                className="text-xs text-[#FCA5A5] bg-[#2B1216] border-2 border-[#EF4444]/60 px-3 py-2.5"
              >
                {analysisError}
              </div>
            )}

            {/* Plain-English Optical Guidance & Visual Notes */}
            <div className="pixel-inset p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#7DD3FC]">
                  Optical Loupe Guidance · {spec.mintMarkTarget.clockPosition}
                </span>
                {analysisConfidence && (
                  <span className="font-mono text-[#94A3B8]">
                    AI Confidence: {analysisConfidence}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[#E2E8F0] leading-relaxed">{opticalGuidance}</p>
              {visualObservations.length > 0 && (
                <ul className="pt-1 space-y-1 text-xs text-[#94A3B8] list-disc list-inside">
                  {visualObservations.map((obs, idx) => (
                    <li key={idx}>{obs}</li>
                  ))}
                </ul>
              )}
            </div>

            {/* Calibration Coin Specimen Tray */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#CBD5E1]">
                  Load Calibration Coin into Loupe (Zero-Training Practice)
                </span>
                <span className="text-[11px] font-mono text-[#94A3B8]">Select to test triage</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {SPECIMEN_PRESETS.map((preset) => {
                  const active = captureMode === 'specimens' && selectedSpecimenId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applySpecimenPreset(preset)}
                      className={`group flex flex-col items-start p-2 border-2 text-left transition-all cursor-pointer ${
                        active
                          ? 'border-[#F59E0B] bg-[#1D1A12] shadow-[2px_2px_0px_0px_#05070B]'
                          : 'border-[#232E40] bg-[#0B0F17] hover:border-[#475569]'
                      }`}
                    >
                      <div className="w-full aspect-square overflow-hidden bg-[#070A0F] mb-1.5 border border-[#232E40]">
                        <img
                          src={preset.imageUrl}
                          alt={preset.label}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <span className="text-[11px] font-semibold text-[#F1F5F9] leading-tight line-clamp-1">
                        {preset.label}
                      </span>
                      <span
                        className={`text-[10px] font-mono leading-tight mt-0.5 line-clamp-1 ${
                          preset.varietyCode ? 'text-[#FBBF24]' : 'text-[#94A3B8]'
                        }`}
                      >
                        {preset.varietyCode ? 'Sleeper Check' : 'Bulk Unc'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN (5 cols): Rapid Attribution, Sleeper Brake & Honest Condition Valuation */}
        <section
          aria-label="Coin attribution and honest valuation"
          className="lg:col-span-5 pixel-panel p-4 sm:p-5 space-y-5"
        >
          {/* SLEEPER BRAKE INTERRUPTION BANNER */}
          {valuation.sleeperMatch && (
            <div
              role="alert"
              className="border-2 border-[#F59E0B] bg-[#1F170B] shadow-[3px_3px_0px_0px_#05070B] p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 text-[#FBBF24]">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <h2 className="font-display text-xs sm:text-[13px] leading-snug font-bold text-[#FEF3C7]">
                    Sleeper Brake: {valuation.sleeperMatch.title.replace(/-/g, '\u2011')}
                  </h2>
                </div>
              </div>
              <p className="text-xs text-[#E2E8F0] leading-relaxed">
                {valuation.sleeperMatch.diagnosticCheck}
              </p>
              <div className="pt-2.5 border-t border-[#F59E0B]/35 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[#A8B5C8]">{valuation.sleeperMatch.commonSiblingLabel}</div>
                  <div className="font-mono tabular-nums font-medium text-[#CBD5E1] mt-0.5">
                    {formatPriceRange(
                      valuation.sleeperMatch.commonSiblingRange[0],
                      valuation.sleeperMatch.commonSiblingRange[1]
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-[#FBBF24] font-semibold">This Sleeper Band</div>
                  <div className="font-mono tabular-nums font-bold text-[#FEF3C7] mt-0.5">
                    {formatPriceRange(valuation.lowEstimate, valuation.highEstimate)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* OPTIONAL DIE VARIETY CHECK PROMPT */}
          {possibleDieVarieties.length > 0 && (
            <div className="border-2 border-[#38BDF8]/60 bg-[#0D1A26] p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#7DD3FC]">
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                Known Rare Die Variety for {year} — Quick Visual Check
              </div>
              {possibleDieVarieties.map((v) => {
                const isChecked = varietyCode === v.code;
                return (
                  <label
                    key={v.code}
                    className="flex items-start gap-2.5 text-xs text-[#E2E8F0] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => setVarietyCode(e.target.checked ? v.code : '')}
                      className="mt-0.5 h-4 w-4 accent-[#F59E0B]"
                    />
                    <span>
                      <strong className="text-[#FBBF24]">{v.title}</strong>: {v.diagnosticCheck}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {/* 1. Fast Attribution Grid */}
          <div className="space-y-4">
            <div>
              <label htmlFor="coin-series-select" className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                Coin Series (20th-Century US)
              </label>
              <select
                id="coin-series-select"
                value={series}
                onChange={(e) => handleSeriesChange(e.target.value as CoinSeriesId)}
                className="w-full min-h-[42px] px-3 py-2 text-sm font-semibold text-[#F1F5F9] pixel-inset"
              >
                {COIN_SERIES_LIST.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startYear}–{s.endYear})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-12 gap-3">
              {/* Year Stepper */}
              <div className="col-span-7">
                <label htmlFor="coin-year-input" className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                  Year ({spec.startYear}–{spec.endYear})
                </label>
                <div className="flex items-center">
                  <button
                    type="button"
                    aria-label="Previous year"
                    onClick={() => setYear((y) => Math.max(spec.startYear, y - 1))}
                    className="min-h-[42px] min-w-[40px] flex items-center justify-center bg-[#18202F] border-2 border-r-0 border-[#2A3548] text-[#F1F5F9] hover:bg-[#1E293B] cursor-pointer"
                  >
                    <Minus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <input
                    id="coin-year-input"
                    type="number"
                    min={spec.startYear}
                    max={spec.endYear}
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="w-full min-h-[42px] text-center font-mono tabular-nums text-base font-bold text-[#FBBF24] bg-[#090C12] border-2 border-[#2A3548]"
                  />
                  <button
                    type="button"
                    aria-label="Next year"
                    onClick={() => setYear((y) => Math.min(spec.endYear, y + 1))}
                    className="min-h-[42px] min-w-[40px] flex items-center justify-center bg-[#18202F] border-2 border-l-0 border-[#2A3548] text-[#F1F5F9] hover:bg-[#1E293B] cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Roll Quantity */}
              <div className="col-span-5">
                <label htmlFor="coin-qty-input" className="block text-xs font-semibold text-[#94A3B8] mb-1.5">
                  Roll Qty
                </label>
                <div className="flex items-center">
                  <input
                    id="coin-qty-input"
                    type="number"
                    min={1}
                    max={5000}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                    className="w-full min-h-[42px] px-2.5 text-center font-mono tabular-nums text-sm font-bold text-[#F1F5F9] bg-[#090C12] border-2 border-[#2A3548]"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => (q === 1 ? defaultRollQty : q + 10))}
                    title="Bulk roll shortcut"
                    className="min-h-[42px] px-2.5 text-xs font-mono font-bold bg-[#18202F] border-2 border-l-0 border-[#2A3548] text-[#7DD3FC] hover:bg-[#1E293B] whitespace-nowrap cursor-pointer"
                  >
                    {quantity === 1 ? `×${defaultRollQty}` : '+10'}
                  </button>
                </div>
              </div>
            </div>

            {/* Mint Mark Segmented Buttons */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-[#94A3B8]">
                  Mint Mark ({spec.mintMarkTarget.clockPosition})
                </span>
                <span className="text-[11px] font-mono text-[#8190A6]">Blank = P</span>
              </div>
              <div
                role="group"
                aria-label="Mint mark selection"
                className={`grid gap-1.5 ${
                  spec.mintMarks.length + 1 <= 4
                    ? 'grid-cols-4'
                    : 'grid-cols-3 sm:grid-cols-6'
                }`}
              >
                {[...spec.mintMarks, 'UNKNOWN' as MintMarkCode].map((mm) => {
                  const active = mintMark === mm;
                  const label = mm === 'P' ? 'None (P)' : mm === 'UNKNOWN' ? 'Unsure' : mm;
                  return (
                    <button
                      key={mm}
                      type="button"
                      onClick={() => setMintMark(mm)}
                      aria-pressed={active}
                      className={`min-h-[42px] px-2 py-1.5 text-xs font-mono font-bold border-2 transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#F59E0B] text-[#0B0E14] border-[#FDE68A] shadow-[2px_2px_0px_0px_#05070B]'
                          : 'bg-[#0B0F17] text-[#CBD5E1] border-[#2A3548] hover:border-[#475569]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2. Zero-Training Surface Condition Translator */}
          <div className="pt-4 border-t-2 border-[#232E40] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F1F5F9]">
                Surface Condition Check (Plain English)
              </span>
              <span className="text-[11px] font-mono text-[#94A3B8]">Sets price band</span>
            </div>

            {/* Luster */}
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-[#94A3B8]">1. Light &amp; Cartwheel Luster</span>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Cartwheel luster">
                {LUSTER_OPTIONS.map((opt) => {
                  const active = luster === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLuster(opt.id)}
                      aria-pressed={active}
                      className={`min-h-[42px] px-2 py-1.5 border-2 text-left transition-colors cursor-pointer ${
                        active
                          ? opt.id === 'cleaned'
                            ? 'border-[#F87171] bg-[#2B1216] text-[#FCA5A5]'
                            : 'border-[#38BDF8] bg-[#0D2132] text-[#E0F2FE]'
                          : 'border-[#232E40] bg-[#0B0F17] text-[#CBD5E1] hover:border-[#475569]'
                      }`}
                    >
                      <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                      <div className="text-[10px] opacity-80 leading-tight mt-0.5 hidden sm:block">
                        {opt.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Contact Marks */}
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-[#94A3B8]">2. Cheek &amp; Field Marks</span>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Surface contact marks">
                {MARKS_OPTIONS.map((opt) => {
                  const active = contactMarks === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setContactMarks(opt.id)}
                      aria-pressed={active}
                      className={`min-h-[40px] px-2 py-1.5 border-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#38BDF8] bg-[#0D2132] text-[#E0F2FE]'
                          : 'border-[#232E40] bg-[#0B0F17] text-[#CBD5E1] hover:border-[#475569]'
                      }`}
                    >
                      <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Strike */}
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-[#94A3B8]">3. High-Point Strike Sharpness</span>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Strike sharpness">
                {STRIKE_OPTIONS.map((opt) => {
                  const active = strike === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStrike(opt.id)}
                      aria-pressed={active}
                      className={`min-h-[40px] px-2 py-1.5 border-2 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[#38BDF8] bg-[#0D2132] text-[#E0F2FE]'
                          : 'border-[#232E40] bg-[#0B0F17] text-[#CBD5E1] hover:border-[#475569]'
                      }`}
                    >
                      <div className="text-xs font-semibold leading-tight">{opt.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {valuation.cleanedWarning && (
              <div className="flex items-start gap-2 text-xs text-[#FCA5A5] bg-[#2B1216] border-2 border-[#EF4444]/60 p-2.5">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Cleaned/wiped luster discounts uncirculated value 45%–60%. Never polish or dip other
                  coins in this trove.
                </span>
              </div>
            )}
          </div>

          {/* 3. Honest Price Range Readout (Retro Phosphor Display Bay) */}
          <div className="pt-4 border-t-2 border-[#232E40] space-y-3">
            <div className="pixel-inset p-3.5 space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-xs text-[#94A3B8]">
                    Honest Range · {formatDateMint(year, mintMark)}
                    {quantity > 1 ? ` (×${quantity} coins)` : ''}
                  </div>
                  <div
                    data-testid="live-price-range"
                    className="font-mono tabular-nums text-2xl font-bold text-[#FBBF24] mt-0.5"
                  >
                    {formatPriceRange(valuation.lowEstimate * quantity, valuation.highEstimate * quantity)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-[#94A3B8]">Metal Floor</div>
                  <div className="font-mono tabular-nums text-xs font-semibold text-[#34D399]">
                    {formatCurrency(valuation.meltFloor * quantity)}
                  </div>
                </div>
              </div>

              <div className="text-xs text-[#CBD5E1]">
                Estimated Band: <strong className="text-[#F1F5F9]">{valuation.gradeBand}</strong>
              </div>
            </div>

            {/* 3-Band Transparency Grid */}
            <div className="grid grid-cols-3 gap-2">
              {valuation.bands.map((band) => (
                <div
                  key={band.gradeRange}
                  className={`border-2 px-2.5 py-2 ${
                    band.active
                      ? 'border-[#F59E0B] bg-[#1F170B]'
                      : 'border-[#232E40] bg-[#0B0F17]'
                  }`}
                >
                  <div className="text-[10px] font-mono text-[#94A3B8]">{band.gradeRange}</div>
                  <div
                    className={`font-mono tabular-nums text-xs font-bold mt-0.5 ${
                      band.active ? 'text-[#FBBF24]' : 'text-[#E2E8F0]'
                    }`}
                  >
                    {formatPriceRange(band.low, band.high)}
                  </div>
                </div>
              ))}
            </div>

            <p className="text-xs text-[#A8B5C8] leading-relaxed">{valuation.gradingAdvice}</p>

            {/* Quick Notes */}
            <div>
              <label htmlFor="coin-notes-input" className="sr-only">
                Optional coin note
              </label>
              <input
                id="coin-notes-input"
                type="text"
                maxLength={500}
                placeholder="Optional note (e.g., end-of-roll toning, tube #3)..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 text-xs text-[#F1F5F9] placeholder-[#64748B] pixel-inset"
              />
            </div>

            {/* Assembly-Line Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => submitCurrentCoin()}
                className={`sm:col-span-8 min-h-[46px] px-4 py-2.5 font-display text-xs font-bold whitespace-nowrap cursor-pointer ${
                  valuation.isSleeper && valuation.sleeperMatch?.severity !== 'semi_key'
                    ? 'bg-[#EA580C] text-[#FFFBEB] border-2 border-[#FDBA74] shadow-[3px_3px_0px_0px_#05070B] hover:bg-[#F97316] active:translate-x-[2px] active:translate-y-[2px]'
                    : 'pixel-btn-amber'
                }`}
              >
                {valuation.isSleeper && valuation.sleeperMatch?.severity !== 'semi_key'
                  ? 'Hold as Sleeper & Next'
                  : 'Log Coin & Next'}
              </button>
              <button
                type="button"
                onClick={() => submitCurrentCoin('needs_macro')}
                className="sm:col-span-4 pixel-btn-ghost min-h-[46px] px-3 py-2.5 text-xs font-semibold text-[#7DD3FC] whitespace-nowrap cursor-pointer"
              >
                Flag Macro Check
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
