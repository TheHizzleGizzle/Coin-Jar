import {
  COIN_SERIES_MAP,
  REFERENCE_SILVER_SPOT_USD,
  SLEEPER_VARIETIES,
} from '../data/numismaticCatalog';
import type {
  CoinRecord,
  CoinSeriesId,
  CoinValuationResult,
  ContactMarksRating,
  LusterRating,
  MintMarkCode,
  SleeperVariety,
  StrikeRating,
  ValuationBand,
} from '../types/coin';

export interface ValuationInput {
  series: CoinSeriesId;
  year: number;
  mintMark: MintMarkCode;
  varietyCode?: string;
  luster: LusterRating;
  contactMarks: ContactMarksRating;
  strike: StrikeRating;
}

/**
 * Finds an exact or date+mint matching sleeper variety from the 20th-century US registry.
 * Note: Overdates / DDO varieties (like 1942/1 Mercury or 1955 DDO Cent) only auto-match
 * when explicitly selected via varietyCode, whereas Key Dates (like 1916-D Mercury or
 * 1932-D Quarter) trigger automatically on series + year + mintMark!
 */
const EXPLICIT_OPT_IN_VARIETIES = new Set([
  '1942-1_MERC',
  '1955_DDO_CENT',
  '1937-D_3LEG_BUFF',
]);

export function findSleeperVariety(
  series: CoinSeriesId,
  year: number,
  mintMark: MintMarkCode,
  varietyCode?: string
): SleeperVariety | null {
  if (varietyCode) {
    const exact = SLEEPER_VARIETIES.find((v) => v.code === varietyCode);
    if (exact && exact.series === series) {
      return exact;
    }
  }

  return (
    SLEEPER_VARIETIES.find(
      (v) =>
        !EXPLICIT_OPT_IN_VARIETIES.has(v.code) &&
        v.series === series &&
        v.year === year &&
        v.mintMark === mintMark
    ) ?? null
  );
}

/**
 * Returns any optional die varieties (like 1942/1 Overdate or 1955 DDO) that an archivist
 * should visually check for a given series + year + mint mark.
 */
export function getPossibleDieVarieties(
  series: CoinSeriesId,
  year: number,
  mintMark: MintMarkCode
): SleeperVariety[] {
  return SLEEPER_VARIETIES.filter(
    (v) =>
      EXPLICIT_OPT_IN_VARIETIES.has(v.code) &&
      v.series === series &&
      v.year === year &&
      (v.mintMark === mintMark || mintMark === 'UNKNOWN')
  );
}

/**
 * Computes silver/copper intrinsic melt floor for a single coin.
 */
export function computeMeltFloor(
  series: CoinSeriesId,
  year: number,
  silverSpotUsd: number = REFERENCE_SILVER_SPOT_USD
): number {
  const spec = COIN_SERIES_MAP[series];
  if (!spec) return 0;

  // Wartime Jefferson Nickels (mid-1942 through 1945) contain 35% silver (0.05626 troy oz)
  if (series === 'jefferson_nickel' && year >= 1942 && year <= 1945) {
    return Number((0.05626 * silverSpotUsd).toFixed(2));
  }

  // 1943 Lincoln Steel Cents have negligible copper melt
  if (series === 'lincoln_wheat_cent') {
    return year === 1943 ? 0.01 : 0.03;
  }

  if (spec.silverOz > 0) {
    return Number((spec.silverOz * silverSpotUsd).toFixed(2));
  }

  return spec.faceValue;
}

/**
 * Converts plain-English visual observations into an honest condition band and price range.
 * Never returns a misleading single-number guess.
 */
export function evaluateCoinValuation(input: ValuationInput): CoinValuationResult {
  const spec = COIN_SERIES_MAP[input.series];
  const meltFloor = computeMeltFloor(input.series, input.year);
  const sleeperMatch = findSleeperVariety(
    input.series,
    input.year,
    input.mintMark,
    input.varietyCode
  );

  // Build 3 uncirculated reference bands
  let lowBandRange: [number, number];
  let midBandRange: [number, number];
  let gemBandRange: [number, number];

  if (sleeperMatch) {
    lowBandRange = sleeperMatch.tierLow;
    midBandRange = sleeperMatch.tierMid;
    gemBandRange = sleeperMatch.tierGem;
  } else {
    // Subtle date-era bump for earlier 20th-century silver
    const earlyBonus =
      input.year <= 1930 && input.series !== 'morgan_dollar' && input.series !== 'peace_dollar'
        ? 1.35
        : 1;
    const baseLow = Math.max(meltFloor * 1.15, Math.round(spec.commonBaseLow * earlyBonus));
    const baseMid = Math.max(baseLow * 1.25, Math.round(spec.commonMid * earlyBonus));
    const baseGem = Math.max(baseMid * 1.6, Math.round(spec.commonGem * earlyBonus));

    lowBandRange = [Math.round(baseLow * 0.9), Math.round(baseLow * 1.25)];
    midBandRange = [Math.round(baseMid * 0.85), Math.round(baseMid * 1.25)];
    gemBandRange = [Math.round(baseGem * 0.85), Math.round(baseGem * 1.35)];
  }

  // Score plain-English observations into a realistic uncirculated band
  const cleanedWarning = input.luster === 'cleaned';

  let activeTierIndex: 0 | 1 | 2 = 1;
  let gradeBand = 'MS-63 to MS-64 (Choice Unc)';

  if (cleanedWarning) {
    activeTierIndex = 0;
    gradeBand = 'Cleaned / Impaired Unc (Details)';
  } else {
    let score = 0;
    if (input.luster === 'blazing') score += 2;
    else if (input.luster === 'satin') score += 1;

    if (input.contactMarks === 'clean') score += 2;
    else if (input.contactMarks === 'light') score += 1;

    if (input.strike === 'sharp') score += 2;
    else if (input.strike === 'average') score += 1;

    if (score >= 5 && input.contactMarks === 'clean' && input.luster === 'blazing') {
      activeTierIndex = 2;
      gradeBand = 'MS-65+ (Gem Unc Candidate)';
    } else if (score >= 3 && input.contactMarks !== 'heavy') {
      activeTierIndex = 1;
      gradeBand = 'MS-63 to MS-64 (Choice Unc)';
    } else {
      activeTierIndex = 0;
      gradeBand = 'MS-60 to MS-62 (Conservative Unc)';
    }
  }

  const bands: ValuationBand[] = [
    {
      label: 'Conservative Unc',
      gradeRange: 'MS-60 to MS-62',
      low: lowBandRange[0],
      high: lowBandRange[1],
      active: !cleanedWarning && activeTierIndex === 0,
    },
    {
      label: 'Choice Unc',
      gradeRange: 'MS-63 to MS-64',
      low: midBandRange[0],
      high: midBandRange[1],
      active: !cleanedWarning && activeTierIndex === 1,
    },
    {
      label: 'Gem Candidate',
      gradeRange: 'MS-65+',
      low: gemBandRange[0],
      high: gemBandRange[1],
      active: !cleanedWarning && activeTierIndex === 2,
    },
  ];

  let lowEstimate: number;
  let highEstimate: number;

  if (cleanedWarning) {
    // Cleaning destroys 45%–60% of numismatic premium but never drops below melt floor
    lowEstimate = Math.max(Math.round(meltFloor), Math.round(lowBandRange[0] * 0.45));
    highEstimate = Math.max(lowEstimate + 2, Math.round(lowBandRange[1] * 0.62));
  } else {
    const selected = bands[activeTierIndex];
    lowEstimate = Math.max(Math.round(meltFloor), selected.low);
    highEstimate = Math.max(lowEstimate + 1, selected.high);
  }

  const isSleeper = sleeperMatch !== null;
  let gradingAdvice =
    'Standard uncirculated survivor. Keep in archival flip or tube; third-party slabbing fees (~$35–$55) typically exceed the value spread.';

  if (cleanedWarning && isSleeper) {
    gradingAdvice =
      'Key date still holds major value even if impaired, but STOP any polishing immediately. Submit to PCGS/NGC strictly for authenticity certification.';
  } else if (cleanedWarning) {
    gradingAdvice =
      'Abrasive wiping strips original cartwheel luster and cuts collector value in half. Never polish or dip remaining coins in this batch.';
  } else if (isSleeper && sleeperMatch.severity !== 'semi_key') {
    gradingAdvice =
      'High-value sleeper candidate! Do not handle surfaces with bare fingers. Isolate in a PVC-free Mylar flip for professional PCGS/NGC authentication and grading.';
  } else if (highEstimate >= 250) {
    gradingAdvice =
      'Top-end Gem spread justifies a second look under a 10x loupe. Realizing MS-65+ prices generally requires third-party certification (PCGS/NGC).';
  }

  const recommendedTriage =
    isSleeper && sleeperMatch.severity !== 'semi_key'
      ? 'sleeper_hold'
      : input.mintMark === 'UNKNOWN' || getPossibleDieVarieties(input.series, input.year, input.mintMark).length > 0
        ? 'needs_macro'
        : 'bulk_verified';

  return {
    meltFloor,
    gradeBand,
    lowEstimate,
    highEstimate,
    bands,
    isSleeper,
    sleeperMatch,
    cleanedWarning,
    gradingAdvice,
    recommendedTriage,
  };
}

export interface EstateSummaryStats {
  totalPieces: number;
  uniqueEntries: number;
  sleeperPieces: number;
  needsMacroPieces: number;
  verifiedBulkPieces: number;
  totalSilverOz: number;
  totalMeltFloor: number;
  totalLowEstimate: number;
  totalMidEstimate: number;
  totalHighEstimate: number;
  bySeries: Array<{
    series: CoinSeriesId;
    name: string;
    pieces: number;
    lowTotal: number;
    highTotal: number;
    sleeperCount: number;
  }>;
}

export function summarizeEstate(coins: CoinRecord[]): EstateSummaryStats {
  let totalPieces = 0;
  let sleeperPieces = 0;
  let needsMacroPieces = 0;
  let verifiedBulkPieces = 0;
  let totalSilverOz = 0;
  let totalMeltFloor = 0;
  let totalLowEstimate = 0;
  let totalHighEstimate = 0;

  const seriesBuckets = new Map<
    CoinSeriesId,
    { pieces: number; lowTotal: number; highTotal: number; sleeperCount: number }
  >();

  for (const coin of coins) {
    const qty = Math.max(1, Math.floor(coin.quantity || 1));
    totalPieces += qty;
    if (coin.triageStatus === 'sleeper_hold') sleeperPieces += qty;
    else if (coin.triageStatus === 'needs_macro') needsMacroPieces += qty;
    else verifiedBulkPieces += qty;

    const spec = COIN_SERIES_MAP[coin.series];
    if (spec) {
      if (coin.series === 'jefferson_nickel' && coin.year >= 1942 && coin.year <= 1945) {
        totalSilverOz += 0.05626 * qty;
      } else {
        totalSilverOz += spec.silverOz * qty;
      }
    }

    totalMeltFloor += coin.meltFloor * qty;
    totalLowEstimate += coin.lowEstimate * qty;
    totalHighEstimate += coin.highEstimate * qty;

    const existing = seriesBuckets.get(coin.series) ?? {
      pieces: 0,
      lowTotal: 0,
      highTotal: 0,
      sleeperCount: 0,
    };
    existing.pieces += qty;
    existing.lowTotal += coin.lowEstimate * qty;
    existing.highTotal += coin.highEstimate * qty;
    if (coin.isSleeper) existing.sleeperCount += qty;
    seriesBuckets.set(coin.series, existing);
  }

  const bySeries = Array.from(seriesBuckets.entries())
    .map(([series, stats]) => ({
      series,
      name: COIN_SERIES_MAP[series]?.name ?? series,
      ...stats,
    }))
    .sort((a, b) => b.highTotal - a.highTotal);

  return {
    totalPieces,
    uniqueEntries: coins.length,
    sleeperPieces,
    needsMacroPieces,
    verifiedBulkPieces,
    totalSilverOz: Number(totalSilverOz.toFixed(2)),
    totalMeltFloor: Math.round(totalMeltFloor),
    totalLowEstimate: Math.round(totalLowEstimate),
    totalMidEstimate: Math.round((totalLowEstimate + totalHighEstimate) / 2),
    totalHighEstimate: Math.round(totalHighEstimate),
    bySeries,
  };
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: amount < 10 ? 2 : 0,
  }).format(amount);
}

export function formatPriceRange(low: number, high: number): string {
  return `${formatCurrency(low)} – ${formatCurrency(high)}`;
}

export function formatDateMint(year: number, mintMark: MintMarkCode): string {
  if (mintMark === 'P') return `${year} (No MM)`;
  if (mintMark === 'UNKNOWN') return `${year}-?`;
  return `${year}-${mintMark}`;
}

export function buildEstateCsv(coins: CoinRecord[], batchNameById: Record<string, string>): string {
  const escape = (val: string | number | boolean): string => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Accession ID',
    'Archive Box / Roll',
    'Year',
    'Mint Mark',
    'Series',
    'Quantity',
    'Sleeper / Variety',
    'Triage Status',
    'Condition Band',
    'Melt Floor (Each)',
    'Honest Low (Each)',
    'Honest High (Each)',
    'Extended Low',
    'Extended High',
    'Notes',
  ];

  const rows = coins.map((c) => {
    const qty = Math.max(1, c.quantity);
    return [
      c.id,
      batchNameById[c.batchId] ?? c.batchId,
      c.year,
      c.mintMark,
      COIN_SERIES_MAP[c.series]?.name ?? c.series,
      qty,
      c.varietyName || 'Standard Strike',
      c.triageStatus,
      c.gradeBand,
      c.meltFloor.toFixed(2),
      c.lowEstimate,
      c.highEstimate,
      c.lowEstimate * qty,
      c.highEstimate * qty,
      c.notes,
    ].map(escape);
  });

  return [headers.map(escape).join(','), ...rows.map((r) => r.join(','))].join('\n');
}
