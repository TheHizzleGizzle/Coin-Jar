import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookMarked,
  Camera,
  Check,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  Eye,
  FileJson,
  FileSpreadsheet,
  LogOut,
  Palette,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { COIN_SERIES_MAP } from '../data/numismaticCatalog';
import type {
  ArchiveBatch,
  CoinRecord,
  CoinSeriesId,
  VaultCollection,
  VaultProfile,
} from '../types/coin';
import {
  THEME_OPTIONS,
  type AppPreferences,
  type AppThemeId,
} from '../types/preferences';
import {
  buildArchiveBackupJson,
  buildEstateCsv,
  buildNotebookLmDossier,
  formatCurrency,
  formatDateMint,
  formatPriceRange,
  summarizeEstate,
} from '../utils/numismatics';
import {
  filterCoinsByHierarchy,
  type DemoInventorySummary,
} from '../utils/vaultHierarchy';
import { DemoDataBanner } from './DemoDataBanner';
import { PWAInstallButton } from './PWAInstallButton';
import { VaultHierarchyPanel } from './VaultHierarchyPanel';

const VAULT_HERO_IMAGE = '/src/assets/images/vault_hero_banner_1797009061987.jpg';

const RING_PALETTE = [
  '#F59E0B', // Molten Gold
  '#38BDF8', // Electric Sky
  '#34D399', // Mint Emerald
  '#F472B6', // Sunset Rose
  '#A78BFA', // Amethyst
  '#FB923C', // Burnished Copper
  '#2DD4BF', // Verdigris Teal
];

interface PortfolioDashboardViewProps {
  profiles: VaultProfile[];
  collections: VaultCollection[];
  batches: ArchiveBatch[];
  coins: CoinRecord[];
  demoSummary: DemoInventorySummary;
  demoClearedMessage: string | null;
  onClearDemoData: () => void;
  onLoadSampleDemo: () => void;
  onQuickStartVault: () => void;
  onCreateProfile: (name: string, relationshipNote: string) => void;
  onDeleteProfile: (profileId: string) => void;
  onCreateCollection: (profileId: string, name: string, description: string) => void;
  onDeleteCollection: (collectionId: string) => void;
  onCreateBatch: (
    profileId: string,
    collectionId: string,
    name: string,
    locationNote: string,
    defaultSeries: CoinSeriesId
  ) => void;
  onDeleteBatch: (batchId: string) => void;
  preferences: AppPreferences;
  onChangeTheme: (theme: AppThemeId) => void;
  onOpenOptions: () => void;
  onStartScanning: (batchId?: string) => void;
  onOpenLedger: (scope?: { profileId?: string; collectionId?: string; batchId?: string }) => void;
  onInspectCoin: (coinId: string) => void;
  onOpenSmartMatch: () => void;
  cloudUserName: string | null;
  cloudSyncStatus: 'local' | 'synced' | 'syncing';
  cloudError: string | null;
  onSignInCloud: () => void;
  onSignOutCloud: () => void;
  onSyncLocalToCloud: () => void;
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function PortfolioDashboardView({
  profiles,
  collections,
  batches,
  coins,
  demoSummary,
  demoClearedMessage,
  onClearDemoData,
  onLoadSampleDemo,
  onQuickStartVault,
  onCreateProfile,
  onDeleteProfile,
  onCreateCollection,
  onDeleteCollection,
  onCreateBatch,
  onDeleteBatch,
  preferences,
  onChangeTheme,
  onOpenOptions,
  onStartScanning,
  onOpenLedger,
  onInspectCoin,
  onOpenSmartMatch,
  cloudUserName,
  cloudSyncStatus,
  cloudError,
  onSignInCloud,
  onSignOutCloud,
  onSyncLocalToCloud,
}: PortfolioDashboardViewProps) {
  const [copiedNotebook, setCopiedNotebook] = useState(false);
  const [showDossierPreview, setShowDossierPreview] = useState(false);
  const [focusedSeries, setFocusedSeries] = useState<string | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);

  const activeProfile = useMemo(
    () => (selectedProfileId ? profiles.find((p) => p.id === selectedProfileId) ?? null : null),
    [profiles, selectedProfileId]
  );

  const scopedCoins = useMemo(
    () =>
      activeProfile
        ? filterCoinsByHierarchy(coins, batches, { profileId: activeProfile.id })
        : coins,
    [coins, batches, activeProfile]
  );

  const scopedBatches = useMemo(
    () => (activeProfile ? batches.filter((b) => b.profileId === activeProfile.id) : batches),
    [batches, activeProfile]
  );

  const scopedCollections = useMemo(
    () =>
      activeProfile ? collections.filter((c) => c.profileId === activeProfile.id) : collections,
    [collections, activeProfile]
  );

  const stats = useMemo(
    () => summarizeEstate(scopedCoins, preferences.silverSpotUsd),
    [scopedCoins, preferences.silverSpotUsd]
  );

  const batchNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of batches) map[b.id] = b.name;
    return map;
  }, [batches]);

  const topPriorityCoins = useMemo(() => {
    return [...scopedCoins]
      .filter((c) => c.triageStatus === 'sleeper_hold' || c.triageStatus === 'needs_macro')
      .sort((a, b) => b.highEstimate * b.quantity - a.highEstimate * a.quantity)
      .slice(0, 4);
  }, [scopedCoins]);

  const notebookDossier = useMemo(
    () =>
      buildNotebookLmDossier({
        coins: scopedCoins,
        batches: scopedBatches,
        profiles: activeProfile ? [activeProfile] : profiles,
        collections: scopedCollections,
        silverSpotUsd: preferences.silverSpotUsd,
      }),
    [scopedCoins, scopedBatches, activeProfile, profiles, scopedCollections, preferences.silverSpotUsd]
  );

  // Compute interactive SVG Vault Allocation Ring arcs
  const ringSegments = useMemo(() => {
    const total = Math.max(1, stats.totalHighEstimate);
    const radius = 58;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    return stats.bySeries.slice(0, 6).map((row, idx) => {
      const fraction = row.highTotal / total;
      const pct = Math.max(1, Math.round(fraction * 100));
      const dashLength = Math.max(4, fraction * circumference - 3);
      const offset = -cumulative * circumference;
      cumulative += fraction;
      return {
        ...row,
        pct,
        color: RING_PALETTE[idx % RING_PALETTE.length],
        dashArray: `${dashLength} ${circumference}`,
        dashOffset: offset,
      };
    });
  }, [stats]);

  const activeRingRow = useMemo(() => {
    if (!focusedSeries) return null;
    return ringSegments.find((s) => s.series === focusedSeries) ?? null;
  }, [focusedSeries, ringSegments]);

  const handleDownloadNotebookLm = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(
      notebookDossier,
      `mimis-keepsake-co-notebooklm-dossier-${stamp}.md`,
      'text/markdown;charset=utf-8;'
    );
  };

  const handleCopyNotebookLm = async () => {
    try {
      await navigator.clipboard.writeText(notebookDossier);
      setCopiedNotebook(true);
      window.setTimeout(() => setCopiedNotebook(false), 2600);
    } catch {
      setShowDossierPreview(true);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildEstateCsv(scopedCoins, batchNameById);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(csv, `mimis-keepsake-co-portfolio-${stamp}.csv`, 'text/csv;charset=utf-8;');
  };

  const handleDownloadBackupJson = () => {
    const json = buildArchiveBackupJson(batches, coins, profiles, collections);
    const stamp = new Date().toISOString().slice(0, 10);
    triggerDownload(json, `mimis-keepsake-co-backup-${stamp}.json`, 'application/json;charset=utf-8;');
  };

  return (
    <div className="space-y-6">
      {/* Prominent 1-Tap Demo Data Clearing Notice */}
      <DemoDataBanner demoSummary={demoSummary} onClearDemoData={onClearDemoData} />

      {/* Confirmation Notice After Clearing Demo Data */}
      {demoClearedMessage && !demoSummary.hasAny && (
        <div
          role="status"
          className="rounded-2xl border border-[#34D399]/50 bg-[#082218]/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#D1FAE5]"
        >
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
            <span>{demoClearedMessage}</span>
          </div>
          {profiles.length === 0 && (
            <button
              type="button"
              onClick={onQuickStartVault}
              className="pixel-btn-amber min-h-[34px] px-3.5 py-1 font-display text-xs font-bold cursor-pointer"
            >
              Create First Vault
            </button>
          )}
        </div>
      )}

      {/* Luminous Vault Hero Stage */}
      <section
        aria-label="Estate portfolio overview hero"
        className="relative overflow-hidden rounded-2xl border border-[var(--border-main)] shadow-2xl"
      >
        {/* Atmospheric Macro Vault Photography Backdrop */}
        <div className="absolute inset-0 bg-[#081022]">
          <img
            src={VAULT_HERO_IMAGE}
            alt="Uncirculated 20th-century silver coins on sapphire velvet tray"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#070E20]/96 via-[#0A1530]/86 to-[#070E20]/62" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#070E20]/90 via-transparent to-[#070E20]/40" />
        </div>

        <div className="relative z-10 p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left 7 cols: Headline, Valuation Range & Primary Actions */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium hero-dark-subtext-preserve">
              <span>{activeProfile ? activeProfile.name : 'Papa & Mimi’s Coin Vault'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {stats.totalPieces.toLocaleString()} coins
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {scopedCollections.length} {scopedCollections.length === 1 ? 'collection' : 'collections'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {scopedBatches.length} {scopedBatches.length === 1 ? 'box' : 'boxes'}
              </span>
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight hero-dark-text-preserve">
                Mimi’s Keepsake Co.
              </h1>
              <p className="text-sm hero-dark-subtext-preserve max-w-xl leading-relaxed">
                Organize family coins cleanly by Profile, Collection, and Box while separating
                liquid silver melt floors from honest uncirculated ranges and high-priority sleeper
                holds.
              </p>
            </div>

            {/* Primary Valuation Callout */}
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 pt-1">
              <div>
                <div className="text-[11px] font-medium hero-dark-subtext-preserve">
                  Honest Portfolio Value
                </div>
                <div className="font-display tabular-nums text-2xl sm:text-3xl font-bold hero-dark-gold-preserve">
                  {formatPriceRange(stats.totalLowEstimate, stats.totalHighEstimate)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium hero-dark-subtext-preserve">
                  Liquid Silver Floor
                </div>
                <div className="font-display tabular-nums text-xl sm:text-2xl font-bold hero-dark-mint-preserve">
                  {formatCurrency(stats.totalMeltFloor)}
                </div>
              </div>
            </div>

            {/* Action Row */}
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => onStartScanning()}
                className="pixel-btn-amber min-h-[42px] inline-flex items-center gap-2 px-5 py-2.5 font-display text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                {stats.totalPieces === 0 ? 'Scan First Coin' : 'Scan Next Coin'}
              </button>
              <button
                type="button"
                onClick={onOpenSmartMatch}
                className="min-h-[42px] rounded-xl bg-white/10 hover:bg-white/18 border border-white/20 backdrop-blur-md inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold hero-dark-text-preserve transition-all whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#7DD3FC]" aria-hidden="true" />
                Smart Match
              </button>
              <button
                type="button"
                onClick={onOpenOptions}
                className="min-h-[42px] rounded-xl bg-white/8 hover:bg-white/16 border border-white/15 backdrop-blur-md inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold hero-dark-text-preserve transition-all whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-[#FDE68A]" aria-hidden="true" />
                Themes &amp; Options
              </button>
              <PWAInstallButton
                variant="compact"
                showGuideFallback
                className="!bg-white/10 hover:!bg-white/20 !border-white/20 !text-[#F8FAFC] min-h-[42px]"
              />
            </div>
          </div>

          {/* Right 5 cols: Interactive SVG Vault Allocation Ring */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl bg-[#071024]/78 backdrop-blur-md border border-white/15 p-5 flex flex-col sm:flex-row items-center gap-5 shadow-xl">
              <div className="relative w-36 h-36 shrink-0">
                <svg
                  viewBox="0 0 140 140"
                  className="w-full h-full -rotate-90"
                  role="img"
                  aria-label="Portfolio value allocation by coin series"
                >
                  <circle
                    cx="70"
                    cy="70"
                    r="58"
                    fill="none"
                    stroke="rgba(148, 184, 240, 0.16)"
                    strokeWidth="12"
                  />
                  {ringSegments.map((seg) => {
                    const isFocused = focusedSeries === seg.series;
                    return (
                      <circle
                        key={seg.series}
                        cx="70"
                        cy="70"
                        r="58"
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={isFocused ? 15 : 12}
                        strokeDasharray={seg.dashArray}
                        strokeDashoffset={seg.dashOffset}
                        strokeLinecap="round"
                        className="transition-all duration-200 cursor-pointer"
                        opacity={focusedSeries && !isFocused ? 0.35 : 1}
                        onMouseEnter={() => setFocusedSeries(seg.series)}
                        onMouseLeave={() => setFocusedSeries(null)}
                        onClick={() =>
                          setFocusedSeries((prev) => (prev === seg.series ? null : seg.series))
                        }
                      />
                    );
                  })}
                </svg>

                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                  <span className="font-display tabular-nums text-lg font-bold hero-dark-text-preserve leading-tight">
                    {activeRingRow ? `${activeRingRow.pct}%` : formatCurrency(stats.totalMidEstimate)}
                  </span>
                  <span className="text-[10px] hero-dark-subtext-preserve leading-tight mt-0.5 truncate max-w-[92px]">
                    {activeRingRow
                      ? COIN_SERIES_MAP[activeRingRow.series]?.shortName ?? activeRingRow.name
                      : stats.totalPieces === 0
                        ? 'Empty Vault'
                        : 'Midpoint Est.'}
                  </span>
                </div>
              </div>

              <div className="flex-1 min-w-0 w-full space-y-1.5">
                <div className="text-xs font-display font-bold hero-dark-text-preserve mb-2">
                  Value Mix by Series
                </div>
                {ringSegments.length === 0 ? (
                  <p className="text-xs hero-dark-subtext-preserve leading-relaxed">
                    Scan coins into your boxes to populate your live series breakdown ring.
                  </p>
                ) : (
                  ringSegments.slice(0, 4).map((seg) => {
                    const isFocused = focusedSeries === seg.series;
                    return (
                      <button
                        key={seg.series}
                        type="button"
                        onMouseEnter={() => setFocusedSeries(seg.series)}
                        onMouseLeave={() => setFocusedSeries(null)}
                        onClick={() =>
                          setFocusedSeries((prev) => (prev === seg.series ? null : seg.series))
                        }
                        className={`w-full flex items-center justify-between gap-2 text-left px-2 py-1 rounded-lg transition-colors cursor-pointer ${
                          isFocused ? 'bg-white/12' : 'hover:bg-white/8'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: seg.color }}
                            aria-hidden="true"
                          />
                          <span className="text-xs hero-dark-text-preserve truncate">
                            {COIN_SERIES_MAP[seg.series]?.shortName ?? seg.name}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] font-semibold hero-dark-subtext-preserve shrink-0">
                          {seg.pct}%
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Portfolio KPI Strip */}
      <section
        aria-label="Portfolio headline figures"
        className="pixel-panel grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#2A3548]"
      >
        <div className="p-5 space-y-1">
          <div className="text-xs font-semibold text-[#94A3B8]">Honest Portfolio Value</div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#FBBF24]">
            {formatPriceRange(stats.totalLowEstimate, stats.totalHighEstimate)}
          </div>
          <div className="text-xs text-[#A8B5C8] font-mono tabular-nums">
            Midpoint {formatCurrency(stats.totalMidEstimate)} · Condition-banded
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-semibold text-[#94A3B8]">Liquid Silver Melt Floor</div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#34D399]">
            {formatCurrency(stats.totalMeltFloor)}
          </div>
          <div className="text-xs text-[#7DD3FC] font-mono tabular-nums">
            {stats.totalSilverOz} oz silver @ ${preferences.silverSpotUsd.toFixed(2)}/oz
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-semibold text-[#94A3B8]">Cataloged Holdings</div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#F1F5F9]">
            {stats.totalPieces.toLocaleString()} coins
          </div>
          <div className="text-xs text-[#A8B5C8] font-mono tabular-nums">
            {stats.uniqueEntries} lots across {scopedBatches.length}{' '}
            {scopedBatches.length === 1 ? 'box' : 'boxes'}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-semibold text-[#94A3B8]">Priority Sleeper Alerts</div>
          <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#FB7185]">
            {stats.sleeperPieces + stats.needsMacroPieces} flagged
          </div>
          <div className="text-xs text-[#A8B5C8] font-mono tabular-nums">
            {stats.sleeperPieces} sleeper holds · {stats.needsMacroPieces} macro checks
          </div>
        </div>
      </section>

      {/* Main 12-Col Portfolio Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (7 cols): Vault Hierarchy, Sleeper Spotlight & Series Allocation */}
        <div className="lg:col-span-7 space-y-6">
          {/* Structured Vault Hierarchy: Profile -> Collection -> Boxes */}
          <VaultHierarchyPanel
            profiles={profiles}
            collections={collections}
            batches={batches}
            coins={coins}
            silverSpotUsd={preferences.silverSpotUsd}
            selectedProfileId={selectedProfileId}
            onSelectProfile={setSelectedProfileId}
            onCreateProfile={onCreateProfile}
            onDeleteProfile={onDeleteProfile}
            onCreateCollection={onCreateCollection}
            onDeleteCollection={onDeleteCollection}
            onCreateBatch={onCreateBatch}
            onDeleteBatch={onDeleteBatch}
            onStartScanning={onStartScanning}
            onOpenLedgerForScope={(scope) => onOpenLedger(scope)}
            onQuickStartVault={onQuickStartVault}
            onLoadSampleDemo={onLoadSampleDemo}
          />

          {/* Priority Sleeper Holdings Spotlight */}
          <section
            aria-label="Top sleeper holdings spotlight"
            className="pixel-panel p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
                <h2 className="font-display text-base sm:text-lg font-bold text-[#F1F5F9]">
                  Priority Sleeper &amp; Macro Holdings
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onOpenLedger(activeProfile ? { profileId: activeProfile.id } : undefined)}
                className="text-xs font-semibold text-[#7DD3FC] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                Full Ledger
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {topPriorityCoins.length === 0 ? (
              <p className="text-xs text-[#94A3B8] py-3">
                No sleeper coins flagged yet. Scan coins in the Batch Scanner to automatically
                catch key dates and varieties.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {topPriorityCoins.map((coin) => {
                  const spec = COIN_SERIES_MAP[coin.series];
                  const isHold = coin.triageStatus === 'sleeper_hold';
                  return (
                    <button
                      key={coin.id}
                      type="button"
                      onClick={() => onInspectCoin(coin.id)}
                      className="text-left pixel-inset p-3.5 flex items-center gap-3.5 hover:border-[var(--accent-primary)] hover:-translate-y-0.5 transition-all cursor-pointer group"
                    >
                      {coin.localImageUrl ? (
                        <div className="relative w-14 h-14 shrink-0 rounded-full bg-[#050914] ring-2 ring-[#F59E0B]/40 group-hover:ring-[#FBBF24] overflow-hidden shadow-md transition-all">
                          <img
                            src={coin.localImageUrl}
                            alt={`${formatDateMint(coin.year, coin.mintMark)} ${spec?.shortName ?? coin.series}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover scale-105"
                          />
                        </div>
                      ) : (
                        <div className="w-14 h-14 shrink-0 rounded-full bg-[#0B1328] ring-2 ring-[#F59E0B]/40 flex items-center justify-center font-mono text-xs font-bold text-[#FBBF24]">
                          {coin.year}
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[#FBBF24]">
                            {formatDateMint(coin.year, coin.mintMark)}
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              isHold ? 'text-[#FBBF24]' : 'text-[#FB7185]'
                            }`}
                          >
                            {isHold ? 'Sleeper Hold' : 'Macro Check'}
                          </span>
                        </div>
                        <div className="text-sm font-semibold text-[#F1F5F9] truncate group-hover:text-[var(--accent-hover)] transition-colors">
                          {spec?.shortName ?? coin.series}
                        </div>
                        <div className="font-mono tabular-nums text-xs font-bold text-[#E2E8F0]">
                          {formatPriceRange(
                            coin.lowEstimate * coin.quantity,
                            coin.highEstimate * coin.quantity
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Series Allocation Breakdown */}
          <section
            aria-label="Portfolio allocation by coin series"
            className="pixel-panel p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#F1F5F9]">
                Allocation by 20th-Century Series
              </h2>
              <span className="text-xs font-mono text-[#94A3B8]">
                {stats.bySeries.length} series held
              </span>
            </div>

            {stats.bySeries.length === 0 ? (
              <p className="text-xs text-[#94A3B8] py-3">
                No coins logged yet. Select a box above and tap <strong>Scan Box</strong> to begin.
              </p>
            ) : (
              <div className="divide-y divide-[#232E40]">
                {stats.bySeries.map((row, idx) => {
                  const maxBar = Math.max(1, stats.totalHighEstimate);
                  const widthPct = Math.max(
                    6,
                    Math.min(100, Math.round((row.highTotal / maxBar) * 100))
                  );
                  const isHighlighted = focusedSeries === row.series;
                  const barColor = RING_PALETTE[idx % RING_PALETTE.length];
                  return (
                    <div
                      key={row.series}
                      onMouseEnter={() => setFocusedSeries(row.series)}
                      onMouseLeave={() => setFocusedSeries(null)}
                      className={`py-3.5 px-2 -mx-2 rounded-xl space-y-2 transition-colors ${
                        isHighlighted ? 'bg-white/5' : ''
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#F1F5F9] truncate">
                            {row.name}
                          </div>
                          <div className="text-xs text-[#94A3B8] font-mono tabular-nums">
                            {row.pieces} {row.pieces === 1 ? 'coin' : 'coins'}
                            {row.sleeperCount > 0 && (
                              <span className="text-[#FBBF24]">
                                {' '}
                                · {row.sleeperCount}{' '}
                                {row.sleeperCount === 1 ? 'sleeper hold' : 'sleeper holds'}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="font-mono tabular-nums text-sm font-bold text-[#F1F5F9] whitespace-nowrap">
                          {formatPriceRange(row.lowTotal, row.highTotal)}
                        </div>
                      </div>
                      <div className="h-2.5 w-full rounded-full pixel-inset overflow-hidden p-[2px]">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${widthPct}%`,
                            background:
                              row.sleeperCount > 0
                                ? 'linear-gradient(90deg, var(--bar-primary-end), var(--bar-primary-start))'
                                : `linear-gradient(90deg, ${barColor}, var(--bar-secondary-end))`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (5 cols): NotebookLM Export, Mobile PWA Install, Themes, Sync & Estate Rules */}
        <div className="lg:col-span-5 space-y-5">
          {/* Export to NotebookLM (Gemini Notebook) */}
          <section
            aria-label="Export portfolio to NotebookLM Gemini Notebook"
            className="pixel-panel p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <BookMarked className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#F1F5F9]">
                  Export to NotebookLM
                </h2>
              </div>
              <span className="text-xs font-medium text-[#7DD3FC]">Gemini Notebook</span>
            </div>

            <p className="text-xs text-[#A8B5C8] leading-relaxed">
              Package your full coin portfolio, sleeper authentication checklist, melt floor, and
              tailored research prompts into a clean Markdown source file ready to upload or paste
              into NotebookLM.
            </p>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleDownloadNotebookLm}
                disabled={coins.length === 0}
                className="pixel-btn-amber min-h-[44px] w-full inline-flex items-center justify-center gap-2 px-4 py-2 font-display text-xs sm:text-sm font-bold disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                Download NotebookLM Dossier (.md)
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleCopyNotebookLm}
                  disabled={coins.length === 0}
                  className="pixel-btn-ghost min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#34D399] disabled:opacity-50 cursor-pointer"
                >
                  {copiedNotebook ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Copied Source!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      Copy for Notebook
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDossierPreview((prev) => !prev)}
                  className="pixel-btn-ghost min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#7DD3FC] cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  {showDossierPreview ? 'Hide Preview' : 'Preview Source'}
                </button>
              </div>
            </div>

            {showDossierPreview && (
              <div className="pixel-inset p-3.5 max-h-56 overflow-y-auto">
                <pre className="text-[11px] font-mono text-[#CBD5E1] whitespace-pre-wrap leading-relaxed">
                  {notebookDossier}
                </pre>
              </div>
            )}

            <div className="pt-3 border-t border-[#232E40] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#94A3B8]">Other formats</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  disabled={coins.length === 0}
                  className="pixel-btn-ghost px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 text-[#CBD5E1] disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={handleDownloadBackupJson}
                  disabled={coins.length === 0}
                  className="pixel-btn-ghost px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1.5 text-[#CBD5E1] disabled:opacity-50 cursor-pointer"
                >
                  <FileJson className="w-3.5 h-3.5 text-[#FBBF24]" aria-hidden="true" />
                  JSON Backup
                </button>
              </div>
            </div>
          </section>

          {/* Install on Phone (PWA) Card */}
          <section
            aria-label="Install Mimi’s Keepsake Co. as a phone app"
            className="pixel-panel p-5 space-y-3.5"
          >
            <div className="flex items-center gap-3.5">
              <img
                src="/pwa-192x192.png"
                alt="Mimi’s Keepsake Co. mobile app icon"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl border border-[var(--border-main)] shadow-md object-cover shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#F1F5F9]">
                    Install on Your Phone
                  </h2>
                </div>
                <p className="text-xs text-[#A8B5C8] mt-0.5 leading-relaxed">
                  Add Mimi’s Keepsake Co. to your home screen as a full-screen offline-ready app
                  with direct rear-camera scanning.
                </p>
              </div>
            </div>
            <PWAInstallButton variant="primary" showGuideFallback className="w-full" />
          </section>

          {/* Quick Theme Switcher Card */}
          <section
            aria-label="Vault theme selector"
            className="pixel-panel p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-[#7DD3FC]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#F1F5F9]">
                  Vault Themes
                </h2>
              </div>
              <button
                type="button"
                onClick={onOpenOptions}
                className="text-xs font-semibold text-[#7DD3FC] hover:underline cursor-pointer"
              >
                All Options
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="Select vault theme">
              {THEME_OPTIONS.map((t) => {
                const active = preferences.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChangeTheme(t.id)}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)] pixel-inset ring-1 ring-[var(--accent-primary)]/40'
                        : 'border-[var(--border-inset)] bg-[var(--bg-inset)] hover:border-[var(--border-ghost)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="flex items-center gap-1.5" aria-hidden="true">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/25 inline-block shadow-xs"
                          style={{ backgroundColor: t.swatchBg }}
                        />
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/25 inline-block shadow-xs"
                          style={{ backgroundColor: t.swatchAccent }}
                        />
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/25 inline-block shadow-xs"
                          style={{ backgroundColor: t.swatchSecondary }}
                        />
                      </span>
                      {active && (
                        <span className="text-[10px] font-mono font-bold text-[#34D399]">Active</span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-[#F1F5F9] leading-tight">
                      {t.name}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Smartphone & Web Cloud Sync */}
          <section
            aria-label="Cross-device cloud archive sync"
            className="pixel-panel p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#F1F5F9]">
                Smartphone &amp; Web Sync
              </h2>
              <Cloud className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
            </div>

            {cloudUserName ? (
              <div className="space-y-3">
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  Signed in as <strong className="text-[#34D399]">{cloudUserName}</strong>. Syncing
                  boxes and coins across phone and web ({cloudSyncStatus}).
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onSyncLocalToCloud}
                    disabled={cloudSyncStatus === 'syncing'}
                    className="pixel-btn-amber min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold disabled:opacity-60 cursor-pointer"
                  >
                    <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                    Push to Cloud
                  </button>
                  <button
                    type="button"
                    onClick={onSignOutCloud}
                    className="pixel-btn-ghost min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#A8B5C8] leading-relaxed">
                  Saving locally in this browser. Sign in with Google to sync your coin portfolio
                  across phone and desktop.
                </p>
                <button
                  type="button"
                  onClick={onSignInCloud}
                  className="pixel-btn-ghost min-h-[40px] w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#7DD3FC] cursor-pointer"
                >
                  <Cloud className="w-4 h-4" aria-hidden="true" />
                  Sign in with Google to Sync
                </button>
              </div>
            )}

            {cloudError && (
              <p
                role="alert"
                className="text-xs text-[#FCA5A5] bg-[#2B1216] border border-[#EF4444]/60 rounded-xl p-2.5"
              >
                {cloudError}
              </p>
            )}
          </section>

          {/* Concise Estate Handling Protocol */}
          <section
            aria-label="Family archivist handling guidelines"
            className="pixel-panel p-5 space-y-2.5"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#F1F5F9]">
                Zero-Mistake Estate Rules
              </h2>
            </div>
            <ol className="space-y-2 text-xs text-[#CBD5E1] leading-relaxed list-decimal list-inside">
              <li>
                <strong className="text-[#FBBF24]">Never polish, rub, or dip coins.</strong> Even a
                soft cloth cuts uncirculated value by 45%–60%.
              </li>
              <li>
                <strong className="text-[#F1F5F9]">Hold strictly by reeded edges</strong> over a
                soft pad to prevent skin-oil etching.
              </li>
              <li>
                <strong className="text-[#F1F5F9]">Isolate Sleeper Holds first</strong> in PVC-free
                Mylar flips for PCGS/NGC review.
              </li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
