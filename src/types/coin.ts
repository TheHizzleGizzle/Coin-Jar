export type CoinSeriesId =
  | 'morgan_dollar'
  | 'peace_dollar'
  | 'walking_liberty_half'
  | 'franklin_half'
  | 'standing_liberty_quarter'
  | 'washington_quarter'
  | 'mercury_dime'
  | 'roosevelt_dime'
  | 'buffalo_nickel'
  | 'jefferson_nickel'
  | 'lincoln_wheat_cent';

export type MintMarkCode = 'P' | 'D' | 'S' | 'O' | 'CC' | 'W' | 'UNKNOWN';

export type LusterRating = 'cleaned' | 'satin' | 'blazing';
export type ContactMarksRating = 'heavy' | 'light' | 'clean';
export type StrikeRating = 'soft' | 'average' | 'sharp';
export type TriageStatus = 'bulk_verified' | 'needs_macro' | 'sleeper_hold';

export interface MintMarkTarget {
  side: 'obverse' | 'reverse';
  clockPosition: string;
  landmark: string;
  /** Normalized 0-100 coordinates on a centered coin reticle */
  reticleX: number;
  reticleY: number;
  specialYearNote?: string;
}

export interface CoinSeriesSpec {
  id: CoinSeriesId;
  name: string;
  shortName: string;
  denominationLabel: string;
  faceValue: number;
  startYear: number;
  endYear: number;
  diameterMm: number;
  composition: string;
  silverOz: number;
  /** Base uncirculated MS-60–62 common-date anchor in USD */
  commonBaseLow: number;
  /** Base uncirculated MS-63–64 common-date anchor in USD */
  commonMid: number;
  /** Base uncirculated MS-65 common-date anchor in USD */
  commonGem: number;
  mintMarks: MintMarkCode[];
  mintMarkTarget: MintMarkTarget;
  highPointCheck: string;
}

export interface SleeperVariety {
  code: string;
  series: CoinSeriesId;
  year: number;
  /** Empty string means applies to any mint mark or check specified mints */
  mintMark: MintMarkCode;
  title: string;
  severity: 'major_sleeper' | 'key_date' | 'semi_key';
  diagnosticCheck: string;
  commonSiblingLabel: string;
  commonSiblingRange: [number, number];
  /** Uncirculated MS-60..62, MS-63..64, MS-65+ ranges */
  tierLow: [number, number];
  tierMid: [number, number];
  tierGem: [number, number];
  requiresFlipToVerify: boolean;
}

export interface ValuationBand {
  label: string;
  gradeRange: string;
  low: number;
  high: number;
  active: boolean;
}

export interface CoinValuationResult {
  meltFloor: number;
  gradeBand: string;
  lowEstimate: number;
  highEstimate: number;
  bands: ValuationBand[];
  isSleeper: boolean;
  sleeperMatch: SleeperVariety | null;
  cleanedWarning: boolean;
  gradingAdvice: string;
  recommendedTriage: TriageStatus;
}

export interface VaultProfile {
  id: string;
  ownerId: string;
  name: string;
  relationshipNote: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VaultCollection {
  id: string;
  ownerId: string;
  profileId: string;
  name: string;
  description: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ArchiveBatch {
  id: string;
  ownerId: string;
  profileId: string;
  collectionId: string;
  name: string;
  locationNote: string;
  defaultSeries: CoinSeriesId;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CoinRecord {
  id: string;
  ownerId: string;
  batchId: string;
  series: CoinSeriesId;
  year: number;
  mintMark: MintMarkCode;
  varietyCode: string;
  varietyName: string;
  isSleeper: boolean;
  triageStatus: TriageStatus;
  luster: LusterRating;
  contactMarks: ContactMarksRating;
  strike: StrikeRating;
  gradeBand: string;
  lowEstimate: number;
  highEstimate: number;
  meltFloor: number;
  quantity: number;
  notes: string;
  isDemo?: boolean;
  /** Optional local-only image reference (never stored in Firestore) */
  localImageUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OpticalAnalysisResult {
  series: CoinSeriesId;
  year: number | null;
  mintMark: MintMarkCode;
  sideVisible: 'obverse' | 'reverse' | 'unclear';
  mintMarkVisible: boolean;
  suggestedVarietyCode: string;
  luster: LusterRating;
  contactMarks: ContactMarksRating;
  strike: StrikeRating;
  confidence: 'high' | 'medium' | 'low';
  opticalGuidance: string;
  visualObservations: string[];
}

export interface SpecimenPreset {
  id: string;
  label: string;
  caption: string;
  imageUrl: string;
  series: CoinSeriesId;
  year: number;
  mintMark: MintMarkCode;
  varietyCode: string;
  sideVisible: 'obverse' | 'reverse';
  luster: LusterRating;
  contactMarks: ContactMarksRating;
  strike: StrikeRating;
  opticalGuidance: string;
  visualObservations: string[];
}
