import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Camera,
  ImagePlus,
  Loader2,
  Radar,
  Search,
  ShieldAlert,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  COIN_SERIES_LIST,
  COIN_SERIES_MAP,
  SLEEPER_VARIETIES,
  SPECIMEN_PRESETS,
} from '../data/numismaticCatalog';
import type {
  ArchiveBatch,
  CoinRecord,
  CoinSeriesId,
  MintMarkCode,
} from '../types/coin';
import type {
  SmartMatchCandidate,
  SmartMatchKind,
  SmartMatchResult,
} from '../utils/embeddings';
import { formatDateMint, formatPriceRange } from '../utils/numismatics';

export interface SmartMatchSeedRequest {
  id: string;
  queryText?: string;
  imageUrl?: string;
  imageLabel?: string;
  autoRun?: boolean;
}

export interface ScannerPrefillTarget {
  series: CoinSeriesId;
  year?: number;
  mintMark?: MintMarkCode;
  varietyCode?: string;
}

interface SmartMatchViewProps {
  coins: CoinRecord[];
  batches: ArchiveBatch[];
  seedRequest: SmartMatchSeedRequest | null;
  onConsumeSeedRequest: () => void;
  onInspectCoinInLedger: (coinId: string) => void;
  onLoadInScanner: (target: ScannerPrefillTarget) => void;
}

type MatchScope = 'all' | SmartMatchKind;

const SAMPLE_QUERIES: Array<{ label: string; query: string }> = [
  {
    label: 'Winged Dime Sleeper',
    query: 'Small silver dime with winged helmet and fasces on back worth thousands',
  },
  {
    label: 'Cleaned Silver Dollars',
    query: 'Polished or cleaned silver dollars with hairlines from grandfather safe',
  },
  {
    label: 'Wreath Bow Quarter',
    query: 'First year silver quarter with D mint mark centered below the wreath bow',
  },
  {
    label: 'Error & Overdate Coins',
    query: 'Missing buffalo leg, doubled date letters, or overdate numeral error coin',
  },
];

const SERIES_VISUAL_HINTS: Record<CoinSeriesId, string> = {
  morgan_dollar:
    'Large heavy silver dollar 38mm, Liberty profile left wearing Phrygian cap with cotton bolls and wheat, heraldic eagle wings spread clutching arrows and olive branch, wreath bow at bottom',
  peace_dollar:
    'Large heavy silver dollar 38mm, Liberty crowned with radiant sun spikes, perched eagle facing sun rays with word PEACE on rock below',
  walking_liberty_half:
    'Large silver half dollar 30mm, full-length Lady Liberty striding toward rising sun draped in American flag, perched eagle on mountain crag with pine sapling',
  franklin_half:
    'Silver half dollar 30mm, Benjamin Franklin bust profile right, cracked Liberty Bell with wooden yoke and small eagle on reverse',
  standing_liberty_quarter:
    'Silver quarter 24mm, full-length standing Liberty holding shield and olive branch inside gateway, flying eagle on reverse',
  washington_quarter:
    'Silver quarter 24mm, George Washington profile left, spread-wing eagle perched on bundle of arrows above olive wreath bow',
  mercury_dime:
    'Small silver dime 18mm, young Liberty wearing winged Phrygian helmet cap, Roman fasces axe bundle wrapped in olive branch on reverse',
  roosevelt_dime:
    'Small silver dime 18mm, Franklin Roosevelt profile left, burning torch flanked by olive and oak branches on reverse',
  buffalo_nickel:
    'Five cent nickel 21mm, Native American chief profile right with braided hair and feathers, standing American bison buffalo on reverse',
  jefferson_nickel:
    'Five cent nickel 21mm, Thomas Jefferson profile left, Monticello mansion dome building on reverse, wartime silver 1942-1945 has giant letter above dome',
  lincoln_wheat_cent:
    'Copper penny cent 19mm, Abraham Lincoln profile right, twin wheat stalks framing ONE CENT on reverse, 1943 zinc steel wartime issue',
};

const SPECIMEN_IMAGE_BY_VARIETY: Record<string, string> = {
  '1916-D_MERC': '/src/assets/images/coin_mercury_1916d_1796991140250.jpg',
  '1932-D_WASH': '/src/assets/images/coin_quarter_1932d_1796991141862.jpg',
};

const SPECIMEN_IMAGE_BY_SERIES: Partial<Record<CoinSeriesId, string>> = {
  morgan_dollar: '/src/assets/images/coin_morgan_1921_1796991140374.jpg',
  mercury_dime: '/src/assets/images/coin_mercury_1916d_1796991140250.jpg',
  washington_quarter: '/src/assets/images/coin_quarter_1932d_1796991141862.jpg',
  walking_liberty_half: '/src/assets/images/coin_walking_half_1943_1796991141066.jpg',
  peace_dollar: '/src/assets/images/coin_peace_1922_1796991141815.jpg',
};

async function imageUrlToBase64(url: string): Promise<{ base64: string; mimeType: string }> {
  if (url.startsWith('data:image/')) {
    const match = url.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (match) {
      return { mimeType: match[1], base64: match[2] };
    }
  }
  const resp = await fetch(url);
  const blob = await resp.blob();
  const mimeType = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      resolve({ base64, mimeType });
    };
    reader.onerror = () => reject(new Error('Could not read reference coin image.'));
    reader.readAsDataURL(blob);
  });
}

export function SmartMatchView({
  coins,
  batches,
  seedRequest,
  onConsumeSeedRequest,
  onInspectCoinInLedger,
  onLoadInScanner,
}: SmartMatchViewProps) {
  const [queryText, setQueryText] = useState<string>('');
  const [scope, setScope] = useState<MatchScope>('all');
  const [queryImageUrl, setQueryImageUrl] = useState<string | null>(null);
  const [queryImageLabel, setQueryImageLabel] = useState<string | null>(null);

  const [isMatching, setIsMatching] = useState<boolean>(false);
  const [matchError, setMatchError] = useState<string | null>(null);
  const [results, setResults] = useState<SmartMatchResult[]>([]);
  const [lastMeta, setLastMeta] = useState<{
    queryMode: 'text' | 'image' | 'multimodal';
    evaluatedCount: number;
    latencyMs: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const batchNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of batches) map[b.id] = b.name;
    return map;
  }, [batches]);

  const allCandidates = useMemo<SmartMatchCandidate[]>(() => {
    const list: SmartMatchCandidate[] = [];

    // 1. User's cataloged trove coins
    for (const coin of coins) {
      const spec = COIN_SERIES_MAP[coin.series];
      const boxName = batchNameById[coin.batchId] ?? 'Archive Box';
      const dateMint = formatDateMint(coin.year, coin.mintMark);
      const totalLow = coin.lowEstimate * coin.quantity;
      const totalHigh = coin.highEstimate * coin.quantity;

      list.push({
        id: `trove:${coin.id}`,
        kind: 'trove_coin',
        coinId: coin.id,
        seriesId: coin.series,
        year: coin.year,
        mintMark: coin.mintMark,
        varietyCode: coin.varietyCode,
        title: `${dateMint} ${spec?.name ?? coin.series}`,
        subtitle: `${boxName} · Qty ${coin.quantity} · ${coin.gradeBand}`,
        description:
          coin.notes ||
          `${coin.luster} luster, ${coin.contactMarks} contact marks, ${coin.strike} strike.`,
        priceRangeLabel: formatPriceRange(totalLow, totalHigh),
        clockPosition: spec?.mintMarkTarget.clockPosition,
        triageStatus: coin.triageStatus,
        imageAssetPath:
          coin.localImageUrl && coin.localImageUrl.startsWith('/src/assets/images/')
            ? coin.localImageUrl
            : undefined,
        searchText: [
          `Cataloged Trove Coin: ${dateMint} ${spec?.name ?? coin.series} (${spec?.denominationLabel ?? ''}).`,
          `Archive Box: ${boxName}. Quantity: ${coin.quantity}.`,
          `Triage: ${coin.triageStatus.replace('_', ' ')}. Variety: ${coin.varietyName || 'Standard strike'}.`,
          `Condition: ${coin.gradeBand}, ${coin.luster} luster, ${coin.contactMarks} contact marks, ${coin.strike} strike.`,
          `Value range: $${totalLow} to $${totalHigh}.`,
          `Visual design: ${SERIES_VISUAL_HINTS[coin.series] ?? ''}.`,
          `Notes: ${coin.notes}`,
        ].join(' '),
      });
    }

    // 2. 17 High-value 20th-century sleeper varieties
    for (const v of SLEEPER_VARIETIES) {
      const spec = COIN_SERIES_MAP[v.series];
      list.push({
        id: `sleeper:${v.code}`,
        kind: 'sleeper_variety',
        seriesId: v.series,
        year: v.year,
        mintMark: v.mintMark,
        varietyCode: v.code,
        title: v.title,
        subtitle: `${spec?.name ?? v.series} · ${v.severity.replace('_', ' ')}`,
        description: v.diagnosticCheck,
        priceRangeLabel: formatPriceRange(v.tierLow[0], v.tierGem[1]),
        clockPosition: spec?.mintMarkTarget.clockPosition,
        triageStatus: 'sleeper_hold',
        imageAssetPath: SPECIMEN_IMAGE_BY_VARIETY[v.code],
        searchText: [
          `Rare Sleeper Variety: ${v.title} (${v.year} mint mark ${v.mintMark}).`,
          `Series: ${spec?.name ?? v.series} (${spec?.composition ?? ''}).`,
          `Mint mark location: ${spec?.mintMarkTarget.clockPosition ?? ''} ${spec?.mintMarkTarget.landmark ?? ''}.`,
          `Diagnostic check: ${v.diagnosticCheck}`,
          `Value: $${v.tierLow[0]} to $${v.tierGem[1]} vs common ${v.commonSiblingLabel}.`,
          `Visual design: ${SERIES_VISUAL_HINTS[v.series] ?? ''}.`,
        ].join(' '),
      });
    }

    // 3. 11 20th-century US coin series specifications
    for (const s of COIN_SERIES_LIST) {
      list.push({
        id: `series:${s.id}`,
        kind: 'coin_series',
        seriesId: s.id,
        year: s.startYear,
        mintMark: 'P',
        title: `${s.name} (${s.startYear}–${s.endYear})`,
        subtitle: `${s.denominationLabel} · ${s.composition} · ${s.diameterMm} mm`,
        description: `Mint mark at ${s.mintMarkTarget.clockPosition}: ${s.mintMarkTarget.landmark}`,
        priceRangeLabel: formatPriceRange(s.commonBaseLow, s.commonGem),
        clockPosition: s.mintMarkTarget.clockPosition,
        imageAssetPath: SPECIMEN_IMAGE_BY_SERIES[s.id],
        searchText: [
          `US Coin Series: ${s.name} (${s.shortName}), ${s.denominationLabel}, minted ${s.startYear} to ${s.endYear}.`,
          `Specs: ${s.diameterMm} mm diameter, ${s.composition}, ${s.silverOz} oz silver.`,
          `Mint mark zone: ${s.mintMarkTarget.clockPosition} — ${s.mintMarkTarget.landmark}. ${s.mintMarkTarget.specialYearNote ?? ''}`,
          `Grading high points: ${s.highPointCheck}.`,
          `Visual design: ${SERIES_VISUAL_HINTS[s.id] ?? ''}.`,
        ].join(' '),
      });
    }

    return list;
  }, [coins, batchNameById]);

  const scopedCandidates = useMemo(() => {
    if (scope === 'all') return allCandidates;
    return allCandidates.filter((c) => c.kind === scope);
  }, [allCandidates, scope]);

  const runSmartMatch = useCallback(
    async (override?: { text?: string; imageUrl?: string | null; scopeOverride?: MatchScope }) => {
      const effectiveText = (override?.text !== undefined ? override.text : queryText).trim();
      const effectiveImage =
        override?.imageUrl !== undefined ? override.imageUrl : queryImageUrl;
      const effectiveScope = override?.scopeOverride ?? scope;

      if (!effectiveText && !effectiveImage) {
        setMatchError('Enter a plain-English description or attach a coin photo to match.');
        return;
      }

      const targetCandidates =
        effectiveScope === 'all'
          ? allCandidates
          : allCandidates.filter((c) => c.kind === effectiveScope);

      setIsMatching(true);
      setMatchError(null);

      try {
        let imageBase64: string | undefined;
        let mimeType: string | undefined;

        if (effectiveImage) {
          const encoded = await imageUrlToBase64(effectiveImage);
          imageBase64 = encoded.base64;
          mimeType = encoded.mimeType;
        }

        const resp = await fetch('/api/smart-match', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            queryText: effectiveText,
            imageBase64,
            mimeType,
            candidates: targetCandidates,
            limit: 12,
          }),
        });

        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data?.error || 'Smart Match request failed.');
        }

        setResults(Array.isArray(data.matches) ? data.matches : []);
        setLastMeta({
          queryMode: data.queryMode ?? (effectiveImage && effectiveText ? 'multimodal' : effectiveImage ? 'image' : 'text'),
          evaluatedCount: Number(data.evaluatedCount ?? targetCandidates.length),
          latencyMs: Number(data.latencyMs ?? 0),
        });
      } catch (err: unknown) {
        setMatchError(
          err instanceof Error ? err.message : 'Smart Match could not rank candidates right now.'
        );
      } finally {
        setIsMatching(false);
      }
    },
    [queryText, queryImageUrl, scope, allCandidates]
  );

  // Handle handoff from Batch Scanner or Trove Ledger
  const lastSeedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!seedRequest || seedRequest.id === lastSeedIdRef.current) return;
    lastSeedIdRef.current = seedRequest.id;
    const nextText = seedRequest.queryText ?? '';
    const nextImg = seedRequest.imageUrl ?? null;
    setQueryText(nextText);
    setQueryImageUrl(nextImg);
    setQueryImageLabel(seedRequest.imageLabel ?? (nextImg ? 'Optical Frame' : null));
    setScope('all');
    onConsumeSeedRequest();
    if (seedRequest.autoRun && (nextText || nextImg)) {
      void runSmartMatch({ text: nextText, imageUrl: nextImg, scopeOverride: 'all' });
    }
  }, [seedRequest, onConsumeSeedRequest, runSmartMatch]);

  const handleFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setQueryImageUrl(reader.result);
        setQueryImageLabel(file.name);
        setMatchError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSelectSpecimen = (imageUrl: string, label: string) => {
    setQueryImageUrl(imageUrl);
    setQueryImageLabel(label);
    setMatchError(null);
  };

  const kindMeta: Record<SmartMatchKind, { label: string; colorClass: string }> = {
    sleeper_variety: { label: 'Sleeper Watchlist', colorClass: 'text-[#FBBF24]' },
    trove_coin: { label: 'Cataloged Trove Lot', colorClass: 'text-[#34D399]' },
    coin_series: { label: '20th-Century Series', colorClass: 'text-[#7DD3FC]' },
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#FBBF24]">
            Smart Search &amp; Match
          </h1>
          <p className="text-sm text-[#A8B5C8] mt-1 leading-relaxed">
            Describe a mystery coin in plain English, drop a phone photo, or combine both. Multimodal
            vector matching ranks your cataloged trove, 17 rare sleeper varieties, and 11 US coin
            series by visual and semantic similarity.
          </p>
        </div>
        <div className="text-xs font-mono text-[#7DD3FC] pixel-inset px-3 py-2">
          INDEXED: {allCandidates.length} RECORDS
        </div>
      </div>

      {/* Main 12-Col Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT (5 cols): Multimodal Query Deck */}
        <section
          aria-label="Multimodal search and visual match input"
          className="lg:col-span-5 pixel-panel p-4 sm:p-5 space-y-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSmartMatch();
            }}
            className="space-y-4"
          >
            {/* Scope Filter */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-[#94A3B8]">Search Scope</span>
              <div
                role="group"
                aria-label="Smart match scope"
                className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5"
              >
                {(
                  [
                    { id: 'all', label: `All (${allCandidates.length})` },
                    { id: 'trove_coin', label: `My Trove (${coins.length})` },
                    { id: 'sleeper_variety', label: `Sleepers (${SLEEPER_VARIETIES.length})` },
                    { id: 'coin_series', label: `Series (${COIN_SERIES_LIST.length})` },
                  ] as Array<{ id: MatchScope; label: string }>
                ).map((item) => {
                  const active = scope === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setScope(item.id)}
                      aria-pressed={active}
                      className={`min-h-[36px] px-2.5 py-1.5 text-xs font-semibold border-2 transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#F59E0B] text-[#0B0E14] border-[#FDE68A]'
                          : 'bg-[#0B0F17] text-[#CBD5E1] border-[#232E40] hover:border-[#475569]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Semantic Text Prompt */}
            <div className="space-y-1.5">
              <label
                htmlFor="smart-match-query"
                className="block text-xs font-semibold text-[#94A3B8]"
              >
                Plain-English Description (Optional with Photo)
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#64748B] absolute left-3 top-3 pointer-events-none"
                  aria-hidden="true"
                />
                <textarea
                  id="smart-match-query"
                  rows={3}
                  maxLength={600}
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="e.g., Small silver coin with wings on the helmet and a tiny letter on back, or polished dollars in green tin..."
                  className="w-full pl-9 pr-3 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] pixel-inset resize-none leading-relaxed"
                />
              </div>
            </div>

            {/* Quick-Try Prompts */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono text-[#7DD3FC]">QUICK SEMANTIC QUERIES</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {SAMPLE_QUERIES.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() => {
                      setQueryText(sample.query);
                      void runSmartMatch({ text: sample.query });
                    }}
                    className="text-left px-2.5 py-2 border-2 border-[#232E40] bg-[#0B0F17] hover:border-[#38BDF8] text-xs font-semibold text-[#CBD5E1] hover:text-[#E0F2FE] transition-colors cursor-pointer"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Multimodal Image Drop / Specimen Picker */}
            <div className="pt-3 border-t-2 border-[#232E40] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F1F5F9] inline-flex items-center gap-1.5">
                  <ImagePlus className="w-4 h-4 text-[#FBBF24]" aria-hidden="true" />
                  Visual Photo Match (Multimodal)
                </span>
                {queryImageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setQueryImageUrl(null);
                      setQueryImageLabel(null);
                    }}
                    className="text-xs font-semibold text-[#FCA5A5] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove Photo
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                aria-label="Upload coin photo for visual similarity match"
                className="sr-only"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                aria-label="Take coin photo with camera for visual similarity match"
                className="sr-only"
                onChange={(e) => handleFileUpload(e.target.files?.[0])}
              />

              {queryImageUrl ? (
                <div className="relative bg-[#070A0F] border-2 border-[#F59E0B] p-2.5 flex items-center gap-3 overflow-hidden">
                  <div className="relative w-16 h-16 shrink-0 bg-[#05070B] border border-[#2A3548] overflow-hidden">
                    <img
                      src={queryImageUrl}
                      alt={queryImageLabel ?? 'Selected coin photo'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 crt-scanlines opacity-55" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#FBBF24] truncate">
                      {queryImageLabel ?? 'Coin Photo Attached'}
                    </div>
                    <div className="text-[11px] text-[#94A3B8] mt-0.5">
                      Ready for visual &amp; cross-modal similarity ranking
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="pixel-btn-ghost px-2.5 py-1.5 text-[11px] font-semibold shrink-0 cursor-pointer"
                  >
                    Swap
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="min-h-[50px] border-2 border-dashed border-[#334155] bg-[#0B0F17] hover:border-[#F59E0B] px-3 py-2.5 flex items-center justify-center gap-2 text-xs font-semibold text-[#FBBF24] transition-colors cursor-pointer"
                  >
                    <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                    Snap Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[50px] border-2 border-dashed border-[#334155] bg-[#0B0F17] hover:border-[#38BDF8] px-3 py-2.5 flex items-center justify-center gap-2 text-xs font-semibold text-[#CBD5E1] transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-[#7DD3FC] shrink-0" aria-hidden="true" />
                    Upload Photo
                  </button>
                </div>
              )}

              {/* 1-Click Calibration Coin Match Triggers */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-mono text-[#94A3B8]">
                  OR TEST VISUAL MATCH WITH CALIBRATION COIN:
                </span>
                <div className="grid grid-cols-5 gap-1.5">
                  {SPECIMEN_PRESETS.map((preset) => {
                    const selected = queryImageUrl === preset.imageUrl;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleSelectSpecimen(preset.imageUrl, preset.label)}
                        title={`Use ${preset.label} for visual match`}
                        className={`p-1 border-2 bg-[#070A0F] transition-all cursor-pointer ${
                          selected
                            ? 'border-[#F59E0B] shadow-[2px_2px_0px_0px_#05070B]'
                            : 'border-[#232E40] hover:border-[#475569]'
                        }`}
                      >
                        <img
                          src={preset.imageUrl}
                          alt={preset.label}
                          referrerPolicy="no-referrer"
                          className="w-full aspect-square object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {matchError && (
              <div
                role="alert"
                className="text-xs text-[#FCA5A5] bg-[#2B1216] border-2 border-[#EF4444]/60 px-3 py-2.5"
              >
                {matchError}
              </div>
            )}

            <button
              type="submit"
              disabled={isMatching || (!queryText.trim() && !queryImageUrl)}
              className="w-full pixel-btn-amber min-h-[46px] px-4 py-2.5 font-display text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isMatching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  COMPUTING SIMILARITY...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  RUN SMART MATCH ({scopedCandidates.length})
                </>
              )}
            </button>
          </form>
        </section>

        {/* RIGHT (7 cols): Cosine Similarity Ranked Output */}
        <section
          aria-label="Ranked similarity matches"
          className="lg:col-span-7 space-y-4"
        >
          {results.length === 0 && !isMatching ? (
            <div className="pixel-panel p-8 sm:p-10 text-center space-y-4">
              <div className="w-12 h-12 mx-auto border-2 border-[#38BDF8] bg-[#0D2132] flex items-center justify-center text-[#7DD3FC]">
                <Radar className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-base sm:text-lg font-bold text-[#F1F5F9]">
                  Awaiting Query Vector
                </h2>
                <p className="text-sm text-[#A8B5C8] max-w-md mx-auto leading-relaxed">
                  Type a plain-English description, tap a quick query, or select a coin photo on the
                  left to rank visually and semantically similar coins across your trove and sleeper
                  watchlist.
                </p>
              </div>
              <div className="pt-1 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const q = SAMPLE_QUERIES[0].query;
                    setQueryText(q);
                    void runSmartMatch({ text: q });
                  }}
                  className="pixel-btn-ghost min-h-[38px] px-3.5 py-2 text-xs font-semibold text-[#FBBF24] cursor-pointer"
                >
                  Try Text Match: Winged Dime
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const spec = SPECIMEN_PRESETS[1];
                    setQueryImageUrl(spec.imageUrl);
                    setQueryImageLabel(spec.label);
                    void runSmartMatch({
                      text: '',
                      imageUrl: spec.imageUrl,
                    });
                  }}
                  className="pixel-btn-ghost min-h-[38px] px-3.5 py-2 text-xs font-semibold text-[#7DD3FC] cursor-pointer"
                >
                  Try Visual Match: 1916-D Photo
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Match Telemetry Strip */}
              <div className="pixel-panel px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-display text-xs font-bold text-[#F1F5F9]">
                  TOP SIMILARITY MATCHES ({results.length})
                </div>
                {lastMeta && (
                  <div className="flex items-center gap-3 font-mono text-[#94A3B8]">
                    <span className="text-[#7DD3FC] uppercase">{lastMeta.queryMode} MATCH</span>
                    <span aria-hidden="true">·</span>
                    <span>{lastMeta.evaluatedCount} ranked</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#34D399]">{lastMeta.latencyMs}ms</span>
                  </div>
                )}
              </div>

              {isMatching && results.length === 0 ? (
                <div className="pixel-panel p-10 text-center space-y-3">
                  <Loader2 className="w-7 h-7 animate-spin text-[#FBBF24] mx-auto" aria-hidden="true" />
                  <p className="text-sm font-mono text-[#CBD5E1]">
                    Scoring cosine similarity across {scopedCandidates.length} records...
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {results.map((item, idx) => {
                    const meta = kindMeta[item.kind];
                    const isSleeper =
                      item.kind === 'sleeper_variety' || item.triageStatus === 'sleeper_hold';
                    return (
                      <article
                        key={item.id}
                        className={`pixel-panel p-4 space-y-3 ${
                          idx === 0 ? 'border-[#F59E0B]' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                              <span className="font-mono text-[#64748B]">#{idx + 1}</span>
                              <span className={`inline-flex items-center gap-1 ${meta.colorClass}`}>
                                {isSleeper && (
                                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                )}
                                {meta.label}
                              </span>
                              {item.clockPosition && (
                                <span className="font-mono text-[11px] text-[#94A3B8]">
                                  · {item.clockPosition}
                                </span>
                              )}
                            </div>

                            <h3 className="font-display text-sm sm:text-base font-bold text-[#F1F5F9]">
                              {item.title}
                            </h3>
                            <div className="text-xs text-[#94A3B8]">{item.subtitle}</div>
                          </div>

                          {/* Cosine Match Score + Honest Price Range */}
                          <div className="text-right shrink-0 space-y-1">
                            <div
                              className={`font-mono tabular-nums text-sm font-bold ${
                                isSleeper ? 'text-[#FBBF24]' : 'text-[#38BDF8]'
                              }`}
                            >
                              {item.matchPercent}% MATCH
                            </div>
                            {item.priceRangeLabel && (
                              <div className="font-mono tabular-nums text-xs font-semibold text-[#E2E8F0]">
                                {item.priceRangeLabel}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Stepped Pixel Similarity Meter */}
                        <div className="h-2 w-full bg-[#090C12] border border-[#232E40] overflow-hidden">
                          <div
                            className={`h-full ${isSleeper ? 'pixel-bar-amber' : 'pixel-bar-cyan'}`}
                            style={{ width: `${Math.max(8, item.matchPercent)}%` }}
                          />
                        </div>

                        <p className="text-xs text-[#CBD5E1] leading-relaxed">{item.description}</p>

                        {/* Action Bar */}
                        <div className="pt-2 border-t border-[#232E40] flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                            COSINE {item.score.toFixed(3)}
                          </span>
                          <div className="flex items-center gap-2">
                            {item.kind === 'trove_coin' && item.coinId && (
                              <button
                                type="button"
                                onClick={() => onInspectCoinInLedger(item.coinId!)}
                                className="pixel-btn-ghost min-h-[34px] px-3 py-1.5 text-xs font-semibold text-[#34D399] inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                Inspect in Ledger
                                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                            {item.seriesId && (
                              <button
                                type="button"
                                onClick={() =>
                                  onLoadInScanner({
                                    series: item.seriesId as CoinSeriesId,
                                    year: item.year,
                                    mintMark: (item.mintMark as MintMarkCode) || 'P',
                                    varietyCode: item.varietyCode || '',
                                  })
                                }
                                className="pixel-btn-ghost min-h-[34px] px-3 py-1.5 text-xs font-semibold text-[#FBBF24] inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                                Load in Scanner
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
