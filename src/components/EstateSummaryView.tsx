import { Cloud, CloudUpload, Download, LogOut, ShieldCheck } from 'lucide-react';
import type { ArchiveBatch, CoinRecord } from '../types/coin';
import {
  buildEstateCsv,
  formatCurrency,
  formatPriceRange,
  summarizeEstate,
} from '../utils/numismatics';

interface EstateSummaryViewProps {
  coins: CoinRecord[];
  batches: ArchiveBatch[];
  cloudUserName: string | null;
  cloudSyncStatus: 'local' | 'synced' | 'syncing';
  cloudError: string | null;
  onSignInCloud: () => void;
  onSignOutCloud: () => void;
  onSyncLocalToCloud: () => void;
  onOpenLedgerFilter: () => void;
}

export function EstateSummaryView({
  coins,
  batches,
  cloudUserName,
  cloudSyncStatus,
  cloudError,
  onSignInCloud,
  onSignOutCloud,
  onSyncLocalToCloud,
  onOpenLedgerFilter,
}: EstateSummaryViewProps) {
  const stats = summarizeEstate(coins);

  const handleExportEstateReport = () => {
    const batchNameById: Record<string, string> = {};
    for (const b of batches) batchNameById[b.id] = b.name;
    const csv = buildEstateCsv(coins, batchNameById);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `assay-ledger-estate-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#FBBF24]">
            Estate Valuation Summary
          </h1>
          <p className="text-sm text-[#A8B5C8] mt-1">
            Honest range rollup separating liquid silver melt floor, realistic collector ranges, and
            specialist-graded sleeper upside.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportEstateReport}
          disabled={coins.length === 0}
          className="pixel-btn-amber min-h-[40px] inline-flex items-center gap-2 px-4 py-2 font-display text-xs font-bold disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Download Estate CSV
        </button>
      </div>

      {/* Full-width 4-Column Retro-Futurist KPI Strip */}
      <section
        aria-label="Estate headline figures"
        className="pixel-panel grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y-2 sm:divide-y-0 sm:divide-x-2 divide-[#2A3548]"
      >
        <div className="p-5 space-y-1">
          <div className="text-xs font-semibold text-[#94A3B8]">Cataloged Coins</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#F1F5F9]">
            {stats.totalPieces.toLocaleString()}
          </div>
          <div className="text-xs text-[#7DD3FC] font-mono tabular-nums">
            {stats.uniqueEntries} lots · {stats.totalSilverOz} oz pure silver
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-semibold text-[#94A3B8]">Silver Melt Floor</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#34D399]">
            {formatCurrency(stats.totalMeltFloor)}
          </div>
          <div className="text-xs text-[#A8B5C8]">Baseline precious metal value</div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-semibold text-[#94A3B8]">Honest Trove Range</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#FBBF24]">
            {formatPriceRange(stats.totalLowEstimate, stats.totalHighEstimate)}
          </div>
          <div className="text-xs text-[#A8B5C8]">Depends on verified luster &amp; slabbing</div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-semibold text-[#94A3B8]">Sleeper &amp; Macro Holds</div>
          <div className="font-mono tabular-nums text-2xl font-bold text-[#FB7185]">
            {stats.sleeperPieces + stats.needsMacroPieces}
          </div>
          <div className="text-xs text-[#A8B5C8]">
            {stats.sleeperPieces} sleepers · {stats.needsMacroPieces} awaiting loupe
          </div>
        </div>
      </section>

      {/* 2-Column Breakdown + Family Archivist Checklist & Cloud Sync */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Series Breakdown with Stepped Pixel Bars */}
        <section
          aria-label="Valuation breakdown by coin series"
          className="lg:col-span-7 pixel-panel p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-[#F1F5F9]">
              Breakdown by 20th-Century Series
            </h2>
            <button
              type="button"
              onClick={onOpenLedgerFilter}
              className="text-xs font-semibold text-[#7DD3FC] hover:underline cursor-pointer"
            >
              Open Full Ledger
            </button>
          </div>

          {stats.bySeries.length === 0 ? (
            <p className="text-sm text-[#94A3B8] py-6">No coins logged yet.</p>
          ) : (
            <div className="divide-y divide-[#232E40]">
              {stats.bySeries.map((row) => {
                const maxBar = Math.max(1, stats.totalHighEstimate);
                const widthPct = Math.max(6, Math.min(100, Math.round((row.highTotal / maxBar) * 100)));
                return (
                  <div key={row.series} className="py-3.5 space-y-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-[#F1F5F9]">{row.name}</div>
                        <div className="text-xs text-[#94A3B8] font-mono tabular-nums">
                          {row.pieces} {row.pieces === 1 ? 'coin' : 'coins'}
                          {row.sleeperCount > 0 ? (
                            <span className="text-[#FBBF24]">
                              {' '}· {row.sleeperCount}{' '}
                              {row.sleeperCount === 1 ? 'sleeper hold' : 'sleeper holds'}
                            </span>
                          ) : (
                            ''
                          )}
                        </div>
                      </div>
                      <div className="font-mono tabular-nums text-sm font-bold text-[#F1F5F9] whitespace-nowrap">
                        {formatPriceRange(row.lowTotal, row.highTotal)}
                      </div>
                    </div>
                    <div className="h-2.5 w-full pixel-inset overflow-hidden p-[1px]">
                      <div
                        className={`h-full ${
                          row.sleeperCount > 0 ? 'pixel-bar-amber' : 'pixel-bar-cyan'
                        }`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Cloud Sync + Practical Family Archivist Protocol */}
        <div className="lg:col-span-5 space-y-5">
          {/* Cloud Sync Card */}
          <section
            aria-label="Cross-device cloud archive sync"
            className="pixel-panel p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#F1F5F9]">
                Smartphone &amp; Web Cloud Sync
              </h2>
              <Cloud className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
            </div>

            {cloudUserName ? (
              <div className="space-y-3">
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  Signed in as <strong className="text-[#34D399]">{cloudUserName}</strong>. Your
                  boxes and logged coins sync automatically between your phone scanner and desktop
                  ledger ({cloudSyncStatus}).
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onSyncLocalToCloud}
                    disabled={cloudSyncStatus === 'syncing'}
                    className="pixel-btn-amber min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold disabled:opacity-60 cursor-pointer"
                  >
                    <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                    Push Current Trove to Cloud
                  </button>
                  <button
                    type="button"
                    onClick={onSignOutCloud}
                    className="pixel-btn-ghost min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#A8B5C8] leading-relaxed">
                  Currently saving automatically to this browser. Sign in with Google to sync your
                  family coin catalog securely across smartphone and desktop.
                </p>
                <button
                  type="button"
                  onClick={onSignInCloud}
                  className="pixel-btn-amber min-h-[42px] w-full inline-flex items-center justify-center gap-2 px-4 py-2 font-display text-xs font-bold cursor-pointer"
                >
                  <Cloud className="w-4 h-4" aria-hidden="true" />
                  Sign in with Google to Sync
                </button>
              </div>
            )}

            {cloudError && (
              <p role="alert" className="text-xs text-[#FCA5A5] bg-[#2B1216] border-2 border-[#EF4444]/60 p-2.5">
                {cloudError}
              </p>
            )}
          </section>

          {/* Practical Estate Protocol */}
          <section
            aria-label="Family archivist handling guidelines"
            className="pixel-panel p-5 space-y-3"
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#F1F5F9]">
                Zero-Mistake Estate Rules
              </h2>
            </div>
            <ol className="space-y-2.5 text-xs text-[#CBD5E1] leading-relaxed list-decimal list-inside">
              <li>
                <strong className="text-[#FBBF24]">Never polish, rub, or dip any coin.</strong> Even
                a soft cloth leaves microscopic hairlines that cut uncirculated value by 45%–60%.
              </li>
              <li>
                <strong className="text-[#F1F5F9]">Hold coins strictly by their reeded edges</strong>{' '}
                over a soft felt pad so skin oils never etch permanent fingerprints into mint frost.
              </li>
              <li>
                <strong className="text-[#F1F5F9]">Isolate Sleeper Holds first.</strong> Store
                flagged varieties in archival PVC-free Mylar flips and submit coins over $300 to
                PCGS or NGC before soliciting offers.
              </li>
              <li>
                <strong className="text-[#F1F5F9]">Sell bulk silver separately from key dates.</strong>{' '}
                Export your CSV above and request itemized bids from at least two ANA-member dealers.
              </li>
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
