import { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Download,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { COIN_SERIES_MAP } from '../data/numismaticCatalog';
import type {
  ArchiveBatch,
  CoinRecord,
  ContactMarksRating,
  LusterRating,
  StrikeRating,
  TriageStatus,
  VaultCollection,
  VaultProfile,
} from '../types/coin';
import {
  buildEstateCsv,
  evaluateCoinValuation,
  formatCurrency,
  formatDateMint,
  formatPriceRange,
} from '../utils/numismatics';
import {
  filterCoinsByHierarchy,
  getBatchHierarchyPath,
  type DemoInventorySummary,
} from '../utils/vaultHierarchy';
import { DemoDataBanner } from './DemoDataBanner';

interface TroveLedgerViewProps {
  profiles: VaultProfile[];
  collections: VaultCollection[];
  coins: CoinRecord[];
  batches: ArchiveBatch[];
  demoSummary: DemoInventorySummary;
  onClearDemoData: () => void;
  onUpdateCoin: (coin: CoinRecord) => void;
  onDeleteCoin: (coinId: string) => void;
  onGoToScanner: () => void;
  onGoToPortfolio: () => void;
  initialScope?: { profileId?: string; collectionId?: string; batchId?: string } | null;
  onConsumeInitialScope?: () => void;
  initialSelectedCoinId?: string | null;
  onConsumeInitialSelectedCoin?: () => void;
  onOpenSmartMatch?: (queryText?: string, imageUrl?: string, imageLabel?: string) => void;
  compactLedger?: boolean;
}

type TriageFilter = 'all' | TriageStatus;
type SortMode = 'high_desc' | 'recent' | 'year_asc' | 'year_desc';

const TRIAGE_LABELS: Record<TriageStatus, string> = {
  sleeper_hold: 'Sleeper Hold',
  needs_macro: 'Macro Check',
  bulk_verified: 'Bulk Verified',
};

export function TroveLedgerView({
  profiles,
  collections,
  coins,
  batches,
  demoSummary,
  onClearDemoData,
  onUpdateCoin,
  onDeleteCoin,
  onGoToScanner,
  onGoToPortfolio,
  initialScope,
  onConsumeInitialScope,
  initialSelectedCoinId,
  onConsumeInitialSelectedCoin,
  onOpenSmartMatch,
  compactLedger = false,
}: TroveLedgerViewProps) {
  const [triageFilter, setTriageFilter] = useState<TriageFilter>('all');
  const [profileFilter, setProfileFilter] = useState<string>('all');
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('high_desc');
  const [selectedCoinId, setSelectedCoinId] = useState<string | null>(null);

  useEffect(() => {
    if (!initialScope) return;
    setProfileFilter(initialScope.profileId ?? 'all');
    setCollectionFilter(initialScope.collectionId ?? 'all');
    setBatchFilter(initialScope.batchId ?? 'all');
    onConsumeInitialScope?.();
  }, [initialScope, onConsumeInitialScope]);

  useEffect(() => {
    if (!initialSelectedCoinId) return;
    setSelectedCoinId(initialSelectedCoinId);
    onConsumeInitialSelectedCoin?.();
  }, [initialSelectedCoinId, onConsumeInitialSelectedCoin]);

  const batchPathById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of batches) {
      map[b.id] = getBatchHierarchyPath(b.id, profiles, collections, batches).breadcrumb;
    }
    return map;
  }, [batches, profiles, collections]);

  const batchNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of batches) map[b.id] = b.name;
    return map;
  }, [batches]);

  const filteredCollections = useMemo(
    () =>
      profileFilter === 'all'
        ? collections
        : collections.filter((c) => c.profileId === profileFilter),
    [collections, profileFilter]
  );

  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      if (profileFilter !== 'all' && b.profileId !== profileFilter) return false;
      if (collectionFilter !== 'all' && b.collectionId !== collectionFilter) return false;
      return true;
    });
  }, [batches, profileFilter, collectionFilter]);

  const hierarchyCoins = useMemo(
    () =>
      filterCoinsByHierarchy(coins, batches, {
        profileId: profileFilter,
        collectionId: collectionFilter,
        batchId: batchFilter,
      }),
    [coins, batches, profileFilter, collectionFilter, batchFilter]
  );

  const counts = useMemo(() => {
    let sleepers = 0;
    let macro = 0;
    let bulk = 0;
    for (const c of hierarchyCoins) {
      if (c.triageStatus === 'sleeper_hold') sleepers += 1;
      else if (c.triageStatus === 'needs_macro') macro += 1;
      else bulk += 1;
    }
    return { all: hierarchyCoins.length, sleepers, macro, bulk };
  }, [hierarchyCoins]);

  const filteredCoins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = hierarchyCoins.filter((c) => {
      if (triageFilter !== 'all' && c.triageStatus !== triageFilter) return false;
      if (!q) return true;
      const specName = COIN_SERIES_MAP[c.series]?.name.toLowerCase() ?? '';
      const batchPath = (batchPathById[c.batchId] ?? '').toLowerCase();
      return (
        String(c.year).includes(q) ||
        c.mintMark.toLowerCase().includes(q) ||
        specName.includes(q) ||
        c.varietyName.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q) ||
        batchPath.includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortMode === 'high_desc') return b.highEstimate * b.quantity - a.highEstimate * a.quantity;
      if (sortMode === 'year_asc') return a.year - b.year;
      if (sortMode === 'year_desc') return b.year - a.year;
      return b.createdAt.localeCompare(a.createdAt);
    });

    return list;
  }, [hierarchyCoins, triageFilter, searchQuery, sortMode, batchPathById]);

  const selectedCoin = useMemo(
    () => coins.find((c) => c.id === selectedCoinId) ?? null,
    [coins, selectedCoinId]
  );

  const handleExportCsv = () => {
    const csv = buildEstateCsv(filteredCoins, batchNameById);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `assay-ledger-estate-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleConditionRecalibrate = (
    coin: CoinRecord,
    patch: Partial<{ luster: LusterRating; contactMarks: ContactMarksRating; strike: StrikeRating }>
  ) => {
    const nextLuster = patch.luster ?? coin.luster;
    const nextMarks = patch.contactMarks ?? coin.contactMarks;
    const nextStrike = patch.strike ?? coin.strike;
    const val = evaluateCoinValuation({
      series: coin.series,
      year: coin.year,
      mintMark: coin.mintMark,
      varietyCode: coin.varietyCode,
      luster: nextLuster,
      contactMarks: nextMarks,
      strike: nextStrike,
    });
    onUpdateCoin({
      ...coin,
      luster: nextLuster,
      contactMarks: nextMarks,
      strike: nextStrike,
      gradeBand: val.gradeBand,
      lowEstimate: val.lowEstimate,
      highEstimate: val.highEstimate,
      meltFloor: val.meltFloor,
    });
  };

  return (
    <div className="space-y-5">
      {/* Demo Notice Banner */}
      <DemoDataBanner demoSummary={demoSummary} onClearDemoData={onClearDemoData} compact />

      {/* Header + Export */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#FBBF24]">
            Trove Ledger
          </h1>
          <p className="text-sm text-[#A8B5C8] mt-1">
            High-speed accession table across every Profile, Collection, and Box. Filter sleeper
            holds separately from common bulk silver.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenSmartMatch && (
            <button
              type="button"
              onClick={() => onOpenSmartMatch(searchQuery.trim() || undefined)}
              className="pixel-btn-ghost min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#FBBF24] whitespace-nowrap cursor-pointer"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              AI Smart Match
            </button>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredCoins.length === 0}
            className="pixel-btn-ghost min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#7DD3FC] disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Export CSV ({filteredCoins.length})
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <section aria-label="Filter coin ledger" className="pixel-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented Triage Filter */}
          <div
            role="group"
            aria-label="Filter by triage bucket"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#090C12] border-2 border-[#232E40]"
          >
            {(
              [
                { id: 'all', label: `All (${counts.all})` },
                { id: 'sleeper_hold', label: `Sleeper Holds (${counts.sleepers})` },
                { id: 'needs_macro', label: `Needs Macro (${counts.macro})` },
                { id: 'bulk_verified', label: `Bulk Verified (${counts.bulk})` },
              ] as Array<{ id: TriageFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTriageFilter(tab.id)}
                aria-pressed={triageFilter === tab.id}
                className={`min-h-[34px] px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  triageFilter === tab.id
                    ? 'bg-[#F59E0B] text-[#0B0E14]'
                    : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search
              className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search coins by year, series, box, or note"
              placeholder="Search year, mint, series..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-xs sm:text-sm text-[#F1F5F9] placeholder-[#64748B] pixel-inset"
            />
          </div>
        </div>

        {/* Cascading Hierarchy Filters: Profile -> Collection -> Box + Sort */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[var(--border-inset)]">
          <select
            aria-label="Filter by profile"
            value={profileFilter}
            onChange={(e) => {
              setProfileFilter(e.target.value);
              setCollectionFilter('all');
              setBatchFilter('all');
            }}
            className="min-h-[36px] max-w-[180px] truncate text-xs text-[#F1F5F9] pixel-inset px-2.5 py-1.5"
          >
            <option value="all">All Profiles</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by collection"
            value={collectionFilter}
            onChange={(e) => {
              setCollectionFilter(e.target.value);
              setBatchFilter('all');
            }}
            className="min-h-[36px] max-w-[180px] truncate text-xs text-[#F1F5F9] pixel-inset px-2.5 py-1.5"
          >
            <option value="all">All Collections</option>
            {filteredCollections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by archive box"
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            className="min-h-[36px] max-w-[200px] truncate text-xs text-[#F1F5F9] pixel-inset px-2.5 py-1.5"
          >
            <option value="all">All Boxes &amp; Rolls</option>
            {filteredBatches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort ledger entries"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="min-h-[36px] text-xs text-[#F1F5F9] pixel-inset px-2.5 py-1.5 ml-auto"
          >
            <option value="high_desc">Highest Upside First</option>
            <option value="recent">Recently Logged</option>
            <option value="year_asc">Year (Oldest First)</option>
            <option value="year_desc">Year (Newest First)</option>
          </select>
        </div>
      </section>

      {/* Empty State */}
      {filteredCoins.length === 0 ? (
        <div className="pixel-panel p-10 text-center space-y-3">
          <h2 className="font-display text-lg font-bold text-[#FBBF24]">
            {coins.length === 0 ? 'Your Trove Ledger Is Clean' : 'No matching coins in this view'}
          </h2>
          <p className="text-sm text-[#A8B5C8] max-w-md mx-auto">
            {coins.length === 0
              ? 'Demo items are cleared and your ledger is ready for real coins. Head to the Batch Scanner or set up your Profiles & Boxes first.'
              : 'Clear your search or hierarchy filters to see all cataloged coins.'}
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {onOpenSmartMatch && searchQuery.trim() && (
              <button
                type="button"
                onClick={() => onOpenSmartMatch(searchQuery.trim())}
                className="pixel-btn-amber min-h-[40px] inline-flex items-center gap-2 px-4 py-2 font-display text-xs font-bold cursor-pointer"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                AI Smart Match &ldquo;{searchQuery.trim().slice(0, 24)}&rdquo;
              </button>
            )}
            {coins.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setTriageFilter('all');
                  setProfileFilter('all');
                  setCollectionFilter('all');
                  setBatchFilter('all');
                  setSearchQuery('');
                }}
                className="pixel-btn-ghost min-h-[40px] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Reset Filters
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoToPortfolio}
                className="pixel-btn-ghost min-h-[40px] px-4 py-2 text-xs font-semibold text-[#7DD3FC] cursor-pointer"
              >
                Manage Profiles &amp; Boxes
              </button>
            )}
            {(!onOpenSmartMatch || !searchQuery.trim()) && (
              <button
                type="button"
                onClick={onGoToScanner}
                className="pixel-btn-amber min-h-[40px] px-4 py-2 font-display text-xs font-bold cursor-pointer"
              >
                {coins.length === 0 ? 'Scan Your First Coin' : 'Open Batch Scanner'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Desktop High-Density CRT Table */}
          <div className="hidden md:block pixel-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b-2 border-[#2A3548] bg-[#0F141E] text-xs font-semibold text-[#94A3B8]">
                    <th className="py-3 px-4">Date &amp; Mint</th>
                    <th className="py-3 px-4">Series &amp; Vault Location</th>
                    <th className="py-3 px-4">Triage &amp; Variety</th>
                    <th className="py-3 px-4">Condition Band</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4 text-right">Honest Range (Total)</th>
                    <th className="py-3 px-4 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232E40] text-sm">
                  {filteredCoins.map((coin) => {
                    const spec = COIN_SERIES_MAP[coin.series];
                    const totalLow = coin.lowEstimate * coin.quantity;
                    const totalHigh = coin.highEstimate * coin.quantity;
                    const cellPad = compactLedger ? 'py-2 px-3.5' : 'py-3 px-4';
                    return (
                      <tr
                        key={coin.id}
                        className="hover:bg-[#192233] transition-colors"
                      >
                        <td className={`${cellPad} font-mono tabular-nums font-bold text-[#FBBF24] whitespace-nowrap`}>
                          {formatDateMint(coin.year, coin.mintMark)}
                        </td>
                        <td className={cellPad}>
                          <div className="font-semibold text-[#F1F5F9]">{spec?.name ?? coin.series}</div>
                          <div className="text-xs text-[#94A3B8] truncate max-w-[270px]">
                            {batchPathById[coin.batchId] ?? batchNameById[coin.batchId] ?? 'Archive Box'}
                          </div>
                        </td>
                        <td className={cellPad}>
                          <div
                            className={`text-xs font-semibold flex items-center gap-1.5 ${
                              coin.triageStatus === 'sleeper_hold'
                                ? 'text-[#FBBF24]'
                                : coin.triageStatus === 'needs_macro'
                                  ? 'text-[#FB7185]'
                                  : 'text-[#34D399]'
                            }`}
                          >
                            {coin.isSleeper && (
                              <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            <span>{TRIAGE_LABELS[coin.triageStatus]}</span>
                          </div>
                          {coin.varietyName && (
                            <div className="text-xs text-[#CBD5E1] mt-0.5 truncate max-w-[220px]">
                              {coin.varietyName}
                            </div>
                          )}
                        </td>
                        <td className={`${cellPad} text-xs text-[#CBD5E1] whitespace-nowrap`}>
                          {coin.gradeBand}
                        </td>
                        <td className={`${cellPad} text-right font-mono tabular-nums font-semibold text-[#F1F5F9]`}>
                          {coin.quantity}
                        </td>
                        <td className={`${cellPad} text-right font-mono tabular-nums font-bold text-[#F1F5F9] whitespace-nowrap`}>
                          {formatPriceRange(totalLow, totalHigh)}
                        </td>
                        <td className={`${cellPad} text-right`}>
                          <button
                            type="button"
                            onClick={() => setSelectedCoinId(coin.id)}
                            aria-label={`Inspect ${formatDateMint(coin.year, coin.mintMark)} ${spec?.shortName ?? coin.series}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#7DD3FC] border border-[#2A3548] bg-[#0B0F17] hover:border-[#38BDF8] transition-colors whitespace-nowrap cursor-pointer"
                          >
                            Details
                            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Tactile Row List */}
          <div className="md:hidden pixel-panel divide-y divide-[#232E40]">
            {filteredCoins.map((coin) => {
              const spec = COIN_SERIES_MAP[coin.series];
              const totalLow = coin.lowEstimate * coin.quantity;
              const totalHigh = coin.highEstimate * coin.quantity;
              return (
                <button
                  key={coin.id}
                  type="button"
                  onClick={() => setSelectedCoinId(coin.id)}
                  className="w-full text-left p-4 flex items-center justify-between gap-3 active:bg-[#192233] cursor-pointer"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5F9]">
                      <span className="font-mono tabular-nums text-[#FBBF24]">
                        {formatDateMint(coin.year, coin.mintMark)}
                      </span>
                      <span aria-hidden="true" className="text-[#475569]">
                        ·
                      </span>
                      <span className="truncate">{spec?.shortName ?? coin.series}</span>
                    </div>
                    <div className="text-xs text-[#94A3B8] flex items-center gap-1.5 flex-wrap">
                      <span
                        className={
                          coin.triageStatus === 'sleeper_hold'
                            ? 'font-semibold text-[#FBBF24]'
                            : coin.triageStatus === 'needs_macro'
                              ? 'font-semibold text-[#FB7185]'
                              : 'text-[#34D399]'
                        }
                      >
                        {TRIAGE_LABELS[coin.triageStatus]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Qty {coin.quantity}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{coin.gradeBand.split('(')[0].trim()}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0 flex items-center gap-1.5">
                    <div>
                      <div className="font-mono tabular-nums text-sm font-bold text-[#F1F5F9]">
                        {formatPriceRange(totalLow, totalHigh)}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#34D399]">
                        Melt {formatCurrency(coin.meltFloor * coin.quantity)}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Coin Accession Detail Drawer */}
      {selectedCoin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="coin-detail-heading"
          className="fixed inset-0 z-50 flex items-end md:items-center justify-end bg-black/70 backdrop-blur-xs"
        >
          <div className="w-full md:max-w-lg bg-[#131924] h-[88vh] md:h-full overflow-y-auto border-t-2 md:border-t-0 md:border-l-2 border-[#2A3548] flex flex-col">
            <div className="sticky top-0 z-10 bg-[#0F141E] border-b-2 border-[#2A3548] px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-[#7DD3FC]">
                  ACCESSION · {selectedCoin.id.slice(0, 16)}
                </div>
                <h2 id="coin-detail-heading" className="font-display text-lg font-bold text-[#FBBF24]">
                  {formatDateMint(selectedCoin.year, selectedCoin.mintMark)}{' '}
                  {COIN_SERIES_MAP[selectedCoin.series]?.shortName}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close coin details"
                onClick={() => setSelectedCoinId(null)}
                className="pixel-btn-ghost min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-5 flex-1">
              {selectedCoin.localImageUrl && (
                <div className="relative bg-[#070A0F] border-2 border-[#2A3548] overflow-hidden aspect-[16/10] flex items-center justify-center">
                  <img
                    src={selectedCoin.localImageUrl}
                    alt={`${formatDateMint(selectedCoin.year, selectedCoin.mintMark)} specimen`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain"
                  />
                  <div className="pointer-events-none absolute inset-0 crt-scanlines opacity-50" />
                </div>
              )}

              {/* Honest Value Summary */}
              <div className="pixel-inset p-4 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-[#94A3B8]">
                    Extended Honest Range (×{selectedCoin.quantity})
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[#34D399]">
                    Melt Floor: {formatCurrency(selectedCoin.meltFloor * selectedCoin.quantity)}
                  </span>
                </div>
                <div className="font-mono tabular-nums text-2xl font-bold text-[#FBBF24]">
                  {formatPriceRange(
                    selectedCoin.lowEstimate * selectedCoin.quantity,
                    selectedCoin.highEstimate * selectedCoin.quantity
                  )}
                </div>
                <div className="text-xs text-[#CBD5E1]">
                  {selectedCoin.gradeBand}
                  {selectedCoin.varietyName ? ` · ${selectedCoin.varietyName}` : ''}
                </div>
              </div>

              {/* Triage Status Selector */}
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-[#94A3B8]">Archival Triage Bucket</span>
                <div className="grid grid-cols-3 gap-2">
                  {(['sleeper_hold', 'needs_macro', 'bulk_verified'] as TriageStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onUpdateCoin({ ...selectedCoin, triageStatus: st })}
                      aria-pressed={selectedCoin.triageStatus === st}
                      className={`min-h-[40px] px-2.5 py-2 text-xs font-bold border-2 transition-colors cursor-pointer ${
                        selectedCoin.triageStatus === st
                          ? 'bg-[#F59E0B] text-[#0B0E14] border-[#FDE68A]'
                          : 'bg-[#0B0F17] text-[#CBD5E1] border-[#2A3548] hover:border-[#475569]'
                      }`}
                    >
                      {TRIAGE_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Recalibrate Surface Condition */}
              <div className="space-y-3 pt-2 border-t-2 border-[#232E40]">
                <div className="text-xs font-semibold text-[#F1F5F9]">
                  Recalibrate Surface Observations
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['cleaned', 'satin', 'blazing'] as LusterRating[]).map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => handleConditionRecalibrate(selectedCoin, { luster: l })}
                      className={`min-h-[38px] px-2 text-xs font-semibold border-2 capitalize cursor-pointer ${
                        selectedCoin.luster === l
                          ? 'border-[#38BDF8] bg-[#0D2132] text-[#E0F2FE]'
                          : 'border-[#232E40] bg-[#0B0F17] text-[#94A3B8]'
                      }`}
                    >
                      {l} luster
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['heavy', 'light', 'clean'] as ContactMarksRating[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleConditionRecalibrate(selectedCoin, { contactMarks: m })}
                      className={`min-h-[38px] px-2 text-xs font-semibold border-2 capitalize cursor-pointer ${
                        selectedCoin.contactMarks === m
                          ? 'border-[#38BDF8] bg-[#0D2132] text-[#E0F2FE]'
                          : 'border-[#232E40] bg-[#0B0F17] text-[#94A3B8]'
                      }`}
                    >
                      {m} marks
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['soft', 'average', 'sharp'] as StrikeRating[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => handleConditionRecalibrate(selectedCoin, { strike: s })}
                      className={`min-h-[38px] px-2 text-xs font-semibold border-2 capitalize cursor-pointer ${
                        selectedCoin.strike === s
                          ? 'border-[#38BDF8] bg-[#0D2132] text-[#E0F2FE]'
                          : 'border-[#232E40] bg-[#0B0F17] text-[#94A3B8]'
                      }`}
                    >
                      {s} strike
                    </button>
                  ))}
                </div>
              </div>

              {/* Quantity & Notes */}
              <div className="grid grid-cols-12 gap-3 pt-2 border-t-2 border-[#232E40]">
                <div className="col-span-4">
                  <label htmlFor="detail-qty" className="block text-xs font-semibold text-[#94A3B8] mb-1">
                    Quantity
                  </label>
                  <input
                    id="detail-qty"
                    type="number"
                    min={1}
                    max={5000}
                    value={selectedCoin.quantity}
                    onChange={(e) =>
                      onUpdateCoin({
                        ...selectedCoin,
                        quantity: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full min-h-[40px] px-3 py-1.5 font-mono tabular-nums text-sm text-[#F1F5F9] pixel-inset"
                  />
                </div>
                <div className="col-span-8">
                  <label htmlFor="detail-notes" className="block text-xs font-semibold text-[#94A3B8] mb-1">
                    Archivist Notes
                  </label>
                  <input
                    id="detail-notes"
                    type="text"
                    maxLength={500}
                    value={selectedCoin.notes}
                    onChange={(e) => onUpdateCoin({ ...selectedCoin, notes: e.target.value })}
                    className="w-full min-h-[40px] px-3 py-1.5 text-sm text-[#F1F5F9] pixel-inset"
                  />
                </div>
              </div>

              {/* Mint Mark Landmark Reference */}
              {COIN_SERIES_MAP[selectedCoin.series] && (
                <div className="text-xs text-[#CBD5E1] pixel-inset p-3.5 space-y-1">
                  <div className="font-semibold text-[#7DD3FC]">
                    Where to Verify Mint Mark ({COIN_SERIES_MAP[selectedCoin.series].mintMarkTarget.clockPosition})
                  </div>
                  <p>{COIN_SERIES_MAP[selectedCoin.series].mintMarkTarget.landmark}</p>
                </div>
              )}
            </div>

            <div className="sticky bottom-0 bg-[#0F141E] border-t-2 border-[#2A3548] px-5 py-3.5 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  onDeleteCoin(selectedCoin.id);
                  setSelectedCoinId(null);
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#FCA5A5] hover:bg-[#2B1216] border-2 border-transparent hover:border-[#EF4444]/60 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Delete Entry
              </button>
              <div className="flex items-center gap-2">
                {onOpenSmartMatch && (
                  <button
                    type="button"
                    onClick={() => {
                      const spec = COIN_SERIES_MAP[selectedCoin.series];
                      const label = `${formatDateMint(selectedCoin.year, selectedCoin.mintMark)} ${spec?.shortName ?? selectedCoin.series}`;
                      setSelectedCoinId(null);
                      onOpenSmartMatch(
                        `${label} ${selectedCoin.varietyName || ''} ${selectedCoin.gradeBand} ${selectedCoin.notes}`.trim(),
                        selectedCoin.localImageUrl,
                        label
                      );
                    }}
                    className="pixel-btn-ghost min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#7DD3FC] cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    Find Similar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedCoinId(null)}
                  className="pixel-btn-amber min-h-[40px] px-5 py-2 font-display text-xs font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
