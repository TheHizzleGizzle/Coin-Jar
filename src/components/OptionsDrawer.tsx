import { useRef, useState } from 'react';
import {
  BookMarked,
  Check,
  Copy,
  Download,
  FileJson,
  FileSpreadsheet,
  Monitor,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ArchiveBatch,
  CoinRecord,
  VaultCollection,
  VaultProfile,
} from '../types/coin';
import {
  DEFAULT_PREFERENCES,
  THEME_OPTIONS,
  type AppPreferences,
} from '../types/preferences';
import {
  buildArchiveBackupJson,
  buildEstateCsv,
  buildNotebookLmDossier,
  parseArchiveBackupJson,
} from '../utils/numismatics';
import type { DemoInventorySummary } from '../utils/vaultHierarchy';
import { PWAInstallButton } from './PWAInstallButton';

interface OptionsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  profiles: VaultProfile[];
  collections: VaultCollection[];
  coins: CoinRecord[];
  batches: ArchiveBatch[];
  demoSummary: DemoInventorySummary;
  onImportBackup: (payload: {
    profiles?: VaultProfile[];
    collections?: VaultCollection[];
    batches: ArchiveBatch[];
    coins: CoinRecord[];
  }) => void;
  onClearDemoData: () => void;
  onResetSampleData: () => void;
}

const SPOT_PRESETS = [28, 31.5, 35, 40];
const ROLL_QTY_PRESETS = [10, 20, 40, 50];

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function OptionsDrawer({
  isOpen,
  onClose,
  preferences,
  onUpdatePreferences,
  profiles,
  collections,
  coins,
  batches,
  demoSummary,
  onImportBackup,
  onClearDemoData,
  onResetSampleData,
}: OptionsDrawerProps) {
  const [copiedNotebook, setCopiedNotebook] = useState(false);
  const [importStatus, setImportStatus] = useState<{
    type: 'ok' | 'err';
    message: string;
  } | null>(null);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const batchNameById: Record<string, string> = {};
  for (const b of batches) batchNameById[b.id] = b.name;

  const handleExportNotebook = () => {
    const md = buildNotebookLmDossier({
      coins,
      batches,
      profiles,
      collections,
      silverSpotUsd: preferences.silverSpotUsd,
    });
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(md, `mimis-keepsake-co-notebooklm-dossier-${stamp}.md`, 'text/markdown;charset=utf-8;');
  };

  const handleCopyNotebook = async () => {
    const md = buildNotebookLmDossier({
      coins,
      batches,
      profiles,
      collections,
      silverSpotUsd: preferences.silverSpotUsd,
    });
    try {
      await navigator.clipboard.writeText(md);
      setCopiedNotebook(true);
      window.setTimeout(() => setCopiedNotebook(false), 2400);
    } catch {
      handleExportNotebook();
    }
  };

  const handleExportCsv = () => {
    const csv = buildEstateCsv(coins, batchNameById);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(csv, `mimis-keepsake-co-portfolio-${stamp}.csv`, 'text/csv;charset=utf-8;');
  };

  const handleExportJson = () => {
    const json = buildArchiveBackupJson(batches, coins, profiles, collections);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(json, `mimis-keepsake-co-backup-${stamp}.json`, 'application/json;charset=utf-8;');
  };

  const handleImportJsonFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const raw = typeof reader.result === 'string' ? reader.result : '';
        const parsed = parseArchiveBackupJson(raw);
        onImportBackup({
          profiles: parsed.profiles,
          collections: parsed.collections,
          batches: parsed.batches,
          coins: parsed.coins,
        });
        setImportStatus({
          type: 'ok',
          message: `Restored ${parsed.coins.length} coin lots across ${parsed.batches.length} boxes.`,
        });
      } catch (err: unknown) {
        setImportStatus({
          type: 'err',
          message: err instanceof Error ? err.message : 'Could not parse JSON backup.',
        });
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="options-drawer-heading"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-end bg-black/70 backdrop-blur-xs"
    >
      <div className="w-full md:max-w-md bg-[var(--bg-surface)] h-[90vh] md:h-full overflow-y-auto border-t-2 md:border-t-0 md:border-l-2 border-[var(--border-main)] flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[var(--bg-inset)] border-b-2 border-[var(--border-main)] px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-4 h-4 theme-accent-text" aria-hidden="true" />
            <div>
              <div className="text-[11px] font-mono text-[#7DD3FC]">CONSOLE PREFERENCES</div>
              <h2 id="options-drawer-heading" className="font-display text-base font-bold theme-accent-text">
                Themes &amp; Options
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close options drawer"
            onClick={onClose}
            className="pixel-btn-ghost min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-6 flex-1">
          {/* 1. Themes */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
              <Palette className="w-4 h-4 text-[#7DD3FC]" aria-hidden="true" />
              <span>Visual Theme</span>
            </div>
            <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="Console theme">
              {THEME_OPTIONS.map((t) => {
                const active = preferences.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onUpdatePreferences({ theme: t.id })}
                    className={`p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)] pixel-inset ring-1 ring-[var(--accent-primary)]/40'
                        : 'border-[var(--border-inset)] bg-[var(--bg-inset)] hover:border-[var(--border-ghost)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#F1F5F9]">{t.name}</div>
                      <div className="text-[11px] text-[#94A3B8] mt-0.5">{t.tagline}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                      <span
                        className="w-4 h-4 rounded-full border border-white/25 inline-block"
                        style={{ backgroundColor: t.swatchBg }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/25 inline-block"
                        style={{ backgroundColor: t.swatchAccent }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-white/25 inline-block"
                        style={{ backgroundColor: t.swatchSecondary }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 1b. Mobile App Install (PWA) */}
          <section className="pt-4 border-t border-[var(--border-inset)] space-y-2.5">
            <div className="text-xs font-semibold text-[#F1F5F9]">Install Mobile App (PWA)</div>
            <PWAInstallButton variant="primary" showGuideFallback className="w-full" />
          </section>

          {/* 2. Display & Optical Preferences */}
          <section className="pt-4 border-t-2 border-[var(--border-inset)] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
              <Monitor className="w-4 h-4 text-[#7DD3FC]" aria-hidden="true" />
              <span>Display &amp; Sorting Preferences</span>
            </div>

            <div className="pixel-inset p-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#F1F5F9]">CRT Scanline Overlay</div>
                <div className="text-[11px] text-[#94A3B8]">
                  Toggle retro scanlines on coin viewfinders
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.crtScanlines}
                onClick={() => onUpdatePreferences({ crtScanlines: !preferences.crtScanlines })}
                className={`min-h-[34px] px-3 text-xs font-mono font-bold border-2 cursor-pointer ${
                  preferences.crtScanlines
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] border-[var(--accent-border)]'
                    : 'bg-[var(--bg-inset)] text-[#94A3B8] border-[var(--border-ghost)]'
                }`}
              >
                {preferences.crtScanlines ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="pixel-inset p-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#F1F5F9]">Compact Ledger Rows</div>
                <div className="text-[11px] text-[#94A3B8]">
                  Tighten table padding for bulk 100+ lot reviews
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.compactLedger}
                onClick={() => onUpdatePreferences({ compactLedger: !preferences.compactLedger })}
                className={`min-h-[34px] px-3 text-xs font-mono font-bold border-2 cursor-pointer ${
                  preferences.compactLedger
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] border-[var(--accent-border)]'
                    : 'bg-[var(--bg-inset)] text-[#94A3B8] border-[var(--border-ghost)]'
                }`}
              >
                {preferences.compactLedger ? 'COMPACT' : 'STANDARD'}
              </button>
            </div>
          </section>

          {/* 3. Valuation & Batch Calibration */}
          <section className="pt-4 border-t-2 border-[var(--border-inset)] space-y-3.5">
            <div className="text-xs font-semibold text-[#F1F5F9]">
              Valuation &amp; Batch Calibration
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="pref-silver-spot" className="text-xs text-[#94A3B8]">
                  Silver Spot Reference ($ / troy oz)
                </label>
                <span className="text-xs font-mono font-bold text-[#34D399]">
                  ${preferences.silverSpotUsd.toFixed(2)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="pref-silver-spot"
                  type="number"
                  min={5}
                  max={500}
                  step={0.5}
                  value={preferences.silverSpotUsd}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (Number.isFinite(next) && next >= 5 && next <= 500) {
                      onUpdatePreferences({ silverSpotUsd: Number(next.toFixed(2)) });
                    }
                  }}
                  className="w-28 min-h-[38px] px-3 py-1.5 font-mono tabular-nums text-sm text-[#F1F5F9] pixel-inset"
                />
                <div className="flex flex-wrap gap-1.5">
                  {SPOT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onUpdatePreferences({ silverSpotUsd: preset })}
                      className={`min-h-[34px] px-2.5 text-xs font-mono border-2 cursor-pointer ${
                        Math.abs(preferences.silverSpotUsd - preset) < 0.01
                          ? 'border-[var(--accent-primary)] bg-[var(--bg-ghost)] theme-accent-text font-bold'
                          : 'border-[var(--border-inset)] bg-[var(--bg-inset)] text-[#94A3B8]'
                      }`}
                    >
                      ${preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs text-[#94A3B8]">
                Scanner Quick Roll Multiplier (Tube / Paper Roll)
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {ROLL_QTY_PRESETS.map((qty) => (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => onUpdatePreferences({ defaultRollQty: qty })}
                    className={`min-h-[36px] text-xs font-mono font-bold border-2 cursor-pointer ${
                      preferences.defaultRollQty === qty
                        ? 'bg-[var(--accent-primary)] text-[var(--accent-ink)] border-[var(--accent-border)]'
                        : 'bg-[var(--bg-inset)] text-[#CBD5E1] border-[var(--border-inset)]'
                    }`}
                  >
                    ×{qty}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 4. NotebookLM & Data Portability */}
          <section className="pt-4 border-t-2 border-[var(--border-inset)] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#F1F5F9]">
              <BookMarked className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
              <span>NotebookLM &amp; Archive Exports</span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={handleExportNotebook}
                className="pixel-btn-amber min-h-[40px] px-3.5 py-2 font-display text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Download NotebookLM Dossier (.md)
              </button>
              <button
                type="button"
                onClick={handleCopyNotebook}
                className="pixel-btn-ghost min-h-[38px] px-3 py-2 text-xs font-semibold text-[#34D399] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedNotebook ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    Copied for NotebookLM!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Dossier for NotebookLM
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                className="pixel-btn-ghost min-h-[38px] px-3 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="pixel-btn-ghost min-h-[38px] px-3 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FileJson className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                Backup JSON
              </button>
            </div>

            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="Import Assay Ledger JSON backup"
              className="sr-only"
              onChange={(e) => handleImportJsonFile(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="w-full pixel-btn-ghost min-h-[38px] px-3 py-2 text-xs font-semibold text-[#7DD3FC] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Restore from JSON Backup
            </button>

            {importStatus && (
              <div
                role="status"
                className={`text-xs px-3 py-2 border-2 ${
                  importStatus.type === 'ok'
                    ? 'text-[#34D399] border-[#34D399]/50 bg-[#082218]'
                    : 'text-[#FCA5A5] border-[#EF4444]/60 bg-[#2B1216]'
                }`}
              >
                {importStatus.message}
              </div>
            )}
          </section>

          {/* 5. Demo Data & Vault Reset Controls */}
          <section className="pt-4 border-t-2 border-[var(--border-inset)] space-y-3">
            <div className="text-xs font-semibold text-[#F1F5F9]">Demo Data &amp; Vault Reset</div>

            {demoSummary.hasAny && (
              <div className="pixel-inset p-3.5 space-y-2.5 border border-[#F59E0B]/40">
                <div className="text-xs text-[#FEF3C7] leading-relaxed">
                  <strong>{demoSummary.coinPieceCount.toLocaleString()} demo coins</strong> and{' '}
                  <strong>{demoSummary.batchCount} sample boxes</strong> are currently active.
                  Clearing removes only demo items—your own real scans stay untouched.
                </div>
                {confirmClearDemo ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClearDemoData();
                        setConfirmClearDemo(false);
                      }}
                      className="min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-bold bg-[#EF4444] text-white cursor-pointer"
                    >
                      Confirm Clear Demo
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearDemo(false)}
                      className="text-xs text-[#94A3B8] px-2 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearDemo(true)}
                    className="w-full min-h-[38px] rounded-xl bg-[#EF4444]/20 hover:bg-[#EF4444] border border-[#EF4444]/60 text-[#FCA5A5] hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Clear All Demo Data
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onUpdatePreferences(DEFAULT_PREFERENCES)}
                className="text-xs font-semibold text-[#94A3B8] hover:text-[#F1F5F9] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset Options
              </button>

              {confirmReset ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onResetSampleData();
                      setConfirmReset(false);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-[#F59E0B] text-[#0B0E14] cursor-pointer"
                  >
                    Load Sample Demo
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="text-xs text-[#94A3B8] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="text-xs font-semibold text-[#7DD3FC] hover:underline cursor-pointer"
                >
                  Load Sample Demo Data
                </button>
              )}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-[var(--bg-inset)] border-t-2 border-[var(--border-main)] px-5 py-3.5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="pixel-btn-amber min-h-[40px] px-5 py-2 font-display text-xs font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
