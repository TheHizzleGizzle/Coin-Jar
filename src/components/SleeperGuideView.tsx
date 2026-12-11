import { useMemo, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import {
  COIN_SERIES_LIST,
  COIN_SERIES_MAP,
  SLEEPER_VARIETIES,
} from '../data/numismaticCatalog';
import type { CoinSeriesId } from '../types/coin';
import { formatPriceRange } from '../utils/numismatics';

export function SleeperGuideView() {
  const [selectedSeries, setSelectedSeries] = useState<CoinSeriesId>('mercury_dime');
  const [watchlistFilter, setWatchlistFilter] = useState<'all' | CoinSeriesId>('all');

  const activeSpec = COIN_SERIES_MAP[selectedSeries];

  const filteredSleepers = useMemo(() => {
    if (watchlistFilter === 'all') return SLEEPER_VARIETIES;
    return SLEEPER_VARIETIES.filter((v) => v.series === watchlistFilter);
  }, [watchlistFilter]);

  return (
    <div className="space-y-8">
      <div className="max-w-3xl">
        <h1 className="font-display text-xl sm:text-2xl font-bold text-[#FBBF24]">
          Mint Mark Locator &amp; Sleeper Field Guide
        </h1>
        <p className="text-sm text-[#A8B5C8] mt-1.5 leading-relaxed">
          Most inherited 20th-century US coins hide their mint mark on the reverse—and a single tiny
          letter can separate a $25 bulk silver coin from a $10,000+ rarity. Use the radar map below
          to pinpoint every mint mark without numismatic training.
        </p>
      </div>

      {/* Section 1: Interactive 8-Bit Oscilloscope Mint-Mark Clock Map */}
      <section
        aria-label="Interactive mint mark clock locator"
        className="pixel-panel p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base sm:text-lg font-bold text-[#F1F5F9]">
            01. Where to Look for the Mint Mark
          </h2>
          <span className="text-xs font-mono text-[#7DD3FC]">
            No letter present = Philadelphia Mint (P)
          </span>
        </div>

        {/* Series Selector Buttons */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Select coin series">
          {COIN_SERIES_LIST.map((s) => {
            const active = selectedSeries === s.id;
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedSeries(s.id)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold border-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#F59E0B] text-[#0B0E14] border-[#FDE68A] shadow-[2px_2px_0px_0px_#05070B]'
                    : 'bg-[#0B0F17] text-[#CBD5E1] border-[#2A3548] hover:border-[#475569]'
                }`}
              >
                {s.shortName}
              </button>
            );
          })}
        </div>

        {/* Visual CRT Oscilloscope Radar + Spec Sheet */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center pt-2">
          <div className="lg:col-span-5 relative bg-[#070A0F] border-2 border-[#2A3548] p-6 flex flex-col items-center justify-center overflow-hidden">
            <div className="pointer-events-none absolute inset-0 crt-scanlines opacity-55" />
            <div className="w-56 h-56 sm:w-64 sm:h-64 relative">
              <svg viewBox="0 0 120 120" className="w-full h-full" aria-label={`Mint mark map for ${activeSpec.name}`}>
                {/* Oscilloscope radar crosshairs */}
                <line x1="60" y1="14" x2="60" y2="106" stroke="rgba(56,189,248,0.18)" strokeWidth="0.7" />
                <line x1="14" y1="60" x2="106" y2="60" stroke="rgba(56,189,248,0.18)" strokeWidth="0.7" />

                {/* Outer clock numerals */}
                <text x="60" y="9" textAnchor="middle" fill="#7DD3FC" fontSize="6.5" fontFamily="IBM Plex Mono">12</text>
                <text x="113" y="62" textAnchor="middle" fill="#7DD3FC" fontSize="6.5" fontFamily="IBM Plex Mono">3</text>
                <text x="60" y="117" textAnchor="middle" fill="#7DD3FC" fontSize="6.5" fontFamily="IBM Plex Mono">6</text>
                <text x="7" y="62" textAnchor="middle" fill="#7DD3FC" fontSize="6.5" fontFamily="IBM Plex Mono">9</text>

                {/* Coin disc */}
                <circle cx="60" cy="60" r="46" fill="#111827" stroke="#38BDF8" strokeWidth="1.5" />
                <circle cx="60" cy="60" r="41" fill="none" stroke="rgba(56,189,248,0.35)" strokeWidth="0.8" strokeDasharray="3 2" />

                {/* Center label */}
                <text x="60" y="55" textAnchor="middle" fill="#F1F5F9" fontSize="6" fontFamily="Silkscreen">
                  {activeSpec.shortName}
                </text>
                <text x="60" y="65" textAnchor="middle" fill="#34D399" fontSize="5" fontFamily="IBM Plex Mono">
                  {activeSpec.mintMarkTarget.side.toUpperCase()} SIDE
                </text>

                {/* Exact mint mark pixel target */}
                <rect
                  x={14 + activeSpec.mintMarkTarget.reticleX * 0.92 - 8}
                  y={14 + activeSpec.mintMarkTarget.reticleY * 0.92 - 8}
                  width="16"
                  height="16"
                  fill="rgba(245, 158, 11, 0.28)"
                  stroke="#FBBF24"
                  strokeWidth="1.5"
                  shapeRendering="crispEdges"
                />
                <rect
                  x={14 + activeSpec.mintMarkTarget.reticleX * 0.92 - 2}
                  y={14 + activeSpec.mintMarkTarget.reticleY * 0.92 - 2}
                  width="4"
                  height="4"
                  fill="#FBBF24"
                  shapeRendering="crispEdges"
                />
              </svg>
            </div>
            <div className="font-mono text-xs font-semibold text-[#FBBF24] mt-2">
              {activeSpec.mintMarkTarget.clockPosition}
            </div>
          </div>

          <dl className="lg:col-span-7 divide-y divide-[#232E40] text-sm">
            <div className="py-3 grid grid-cols-12 gap-3">
              <dt className="col-span-4 text-xs font-semibold text-[#94A3B8]">Series &amp; Years</dt>
              <dd className="col-span-8 font-semibold text-[#F1F5F9]">
                {activeSpec.name} ·{' '}
                <span className="font-mono tabular-nums text-[#FBBF24]">
                  {activeSpec.startYear}–{activeSpec.endYear}
                </span>
              </dd>
            </div>
            <div className="py-3 grid grid-cols-12 gap-3">
              <dt className="col-span-4 text-xs font-semibold text-[#94A3B8]">Exact Landmark</dt>
              <dd className="col-span-8 text-[#E2E8F0] leading-relaxed">
                {activeSpec.mintMarkTarget.landmark}
                {activeSpec.mintMarkTarget.specialYearNote && (
                  <div className="text-xs text-[#FBBF24] font-semibold mt-1">
                    Note: {activeSpec.mintMarkTarget.specialYearNote}
                  </div>
                )}
              </dd>
            </div>
            <div className="py-3 grid grid-cols-12 gap-3">
              <dt className="col-span-4 text-xs font-semibold text-[#94A3B8]">Possible Letters</dt>
              <dd className="col-span-8 font-mono text-[#7DD3FC]">
                {activeSpec.mintMarks.map((m) => (m === 'P' ? 'Blank (P)' : m)).join(' · ')}
              </dd>
            </div>
            <div className="py-3 grid grid-cols-12 gap-3">
              <dt className="col-span-4 text-xs font-semibold text-[#94A3B8]">Metal &amp; Size</dt>
              <dd className="col-span-8 text-[#CBD5E1]">
                {activeSpec.composition} ·{' '}
                <span className="font-mono tabular-nums">{activeSpec.diameterMm} mm</span>
                {activeSpec.silverOz > 0 && (
                  <span className="font-mono tabular-nums text-[#34D399]">
                    {' '}({activeSpec.silverOz} oz silver)
                  </span>
                )}
              </dd>
            </div>
            <div className="py-3 grid grid-cols-12 gap-3">
              <dt className="col-span-4 text-xs font-semibold text-[#94A3B8]">Wear / Grade Check</dt>
              <dd className="col-span-8 text-[#CBD5E1]">{activeSpec.highPointCheck}</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Section 2: High-Value 20th-Century Sleeper Watchlist */}
      <section aria-label="20th-century sleeper watchlist" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold text-[#F1F5F9]">
              02. High-Value Sleeper Watchlist ({filteredSleepers.length} Varieties)
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              The Batch Scanner automatically triggers a Sleeper Brake whenever any of these dates or
              varieties appear.
            </p>
          </div>
          <select
            aria-label="Filter sleeper watchlist by series"
            value={watchlistFilter}
            onChange={(e) => setWatchlistFilter(e.target.value as 'all' | CoinSeriesId)}
            className="min-h-[38px] text-xs sm:text-sm text-[#F1F5F9] pixel-inset px-3 py-1.5"
          >
            <option value="all">All 20th-Century Series</option>
            {COIN_SERIES_LIST.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredSleepers.map((v) => (
            <article
              key={v.code}
              className="pixel-panel p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-[#FBBF24]">
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                    {v.severity === 'major_sleeper'
                      ? 'Major Sleeper'
                      : v.severity === 'key_date'
                        ? 'Key Date'
                        : 'Notable Semi-Key'}
                  </span>
                  <span className="text-[#7DD3FC] font-mono">
                    {COIN_SERIES_MAP[v.series]?.shortName}
                  </span>
                </div>
                <h3 className="font-display text-base font-bold text-[#F1F5F9]">{v.title}</h3>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">{v.diagnosticCheck}</p>
              </div>

              <div className="pt-3 border-t-2 border-[#232E40] grid grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-[#94A3B8]">{v.commonSiblingLabel}</div>
                  <div className="font-mono tabular-nums font-semibold text-[#CBD5E1] mt-0.5">
                    {formatPriceRange(v.commonSiblingRange[0], v.commonSiblingRange[1])}
                  </div>
                </div>
                <div>
                  <div className="text-[#FBBF24] font-semibold">Sleeper Unc Range (MS-60–65)</div>
                  <div className="font-mono tabular-nums font-bold text-[#FEF3C7] mt-0.5">
                    {formatPriceRange(v.tierLow[0], v.tierGem[1])}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
