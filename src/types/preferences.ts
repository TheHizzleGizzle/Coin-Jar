import { REFERENCE_SILVER_SPOT_USD } from '../data/numismaticCatalog';

export type AppThemeId = 'amber' | 'emerald' | 'cobalt' | 'ivory';

export interface AppPreferences {
  theme: AppThemeId;
  crtScanlines: boolean;
  compactLedger: boolean;
  silverSpotUsd: number;
  defaultRollQty: number;
}

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'amber',
  crtScanlines: true,
  compactLedger: false,
  silverSpotUsd: REFERENCE_SILVER_SPOT_USD,
  defaultRollQty: 20,
};

export interface ThemeOptionSpec {
  id: AppThemeId;
  name: string;
  tagline: string;
  swatchBg: string;
  swatchPanel: string;
  swatchAccent: string;
  swatchSecondary: string;
}

export const THEME_OPTIONS: ThemeOptionSpec[] = [
  {
    id: 'amber',
    name: 'Solar Vault',
    tagline: 'Royal midnight sapphire illuminated with molten gold & teal',
    swatchBg: '#091124',
    swatchPanel: '#162A52',
    swatchAccent: '#F59E0B',
    swatchSecondary: '#38BDF8',
  },
  {
    id: 'ivory',
    name: 'Daylight Mint',
    tagline: 'Sunlit pearl parchment with burnished copper & verdigris',
    swatchBg: '#F5F1E8',
    swatchPanel: '#FFFFFF',
    swatchAccent: '#C2410C',
    swatchSecondary: '#0284C7',
  },
  {
    id: 'emerald',
    name: 'Jade Vault',
    tagline: 'Deep botanical emerald glass with luminous mint & gold',
    swatchBg: '#051914',
    swatchPanel: '#0F342A',
    swatchAccent: '#34D399',
    swatchSecondary: '#FBBF24',
  },
  {
    id: 'cobalt',
    name: 'Vapor Horizon',
    tagline: 'Twilight indigo & plum with electric cyan & sunset rose',
    swatchBg: '#120B2B',
    swatchPanel: '#271D56',
    swatchAccent: '#22D3EE',
    swatchSecondary: '#EC4899',
  },
];

const PREFS_STORAGE_KEY = 'assay_ledger_prefs_v1';

export function loadPreferences(): AppPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    const validThemes: AppThemeId[] = ['amber', 'emerald', 'cobalt', 'ivory'];
    return {
      theme: validThemes.includes(parsed.theme as AppThemeId)
        ? (parsed.theme as AppThemeId)
        : DEFAULT_PREFERENCES.theme,
      crtScanlines:
        typeof parsed.crtScanlines === 'boolean'
          ? parsed.crtScanlines
          : DEFAULT_PREFERENCES.crtScanlines,
      compactLedger:
        typeof parsed.compactLedger === 'boolean'
          ? parsed.compactLedger
          : DEFAULT_PREFERENCES.compactLedger,
      silverSpotUsd:
        typeof parsed.silverSpotUsd === 'number' &&
        Number.isFinite(parsed.silverSpotUsd) &&
        parsed.silverSpotUsd >= 5 &&
        parsed.silverSpotUsd <= 500
          ? Number(parsed.silverSpotUsd.toFixed(2))
          : DEFAULT_PREFERENCES.silverSpotUsd,
      defaultRollQty:
        typeof parsed.defaultRollQty === 'number' &&
        Number.isFinite(parsed.defaultRollQty) &&
        parsed.defaultRollQty >= 1 &&
        parsed.defaultRollQty <= 100
          ? Math.round(parsed.defaultRollQty)
          : DEFAULT_PREFERENCES.defaultRollQty,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: AppPreferences): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}
