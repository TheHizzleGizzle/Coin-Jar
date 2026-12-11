import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { BatchScannerView } from './components/BatchScannerView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OptionsDrawer } from './components/OptionsDrawer';
import { PortfolioDashboardView } from './components/PortfolioDashboardView';
import { SleeperGuideView } from './components/SleeperGuideView';
import {
  SmartMatchView,
  type ScannerPrefillTarget,
  type SmartMatchSeedRequest,
} from './components/SmartMatchView';
import { TopNav, type ActiveTab } from './components/TopNav';
import { TroveLedgerView } from './components/TroveLedgerView';
import {
  COIN_SERIES_MAP,
  INITIAL_BATCHES,
  INITIAL_COLLECTIONS,
  INITIAL_PROFILES,
  INITIAL_SEED_COINS,
} from './data/numismaticCatalog';
import {
  auth,
  createCloudBatch,
  createCloudCoin,
  createCloudCollection,
  createCloudProfile,
  deleteCloudCoin,
  deleteCloudHierarchyDocs,
  ensureUserProfile,
  importArchiveToCloud,
  signInWithGoogle,
  signOutUser,
  subscribeToUserArchive,
  updateCloudCoinDetails,
} from './lib/firebase';
import type {
  ArchiveBatch,
  CoinRecord,
  CoinSeriesId,
  VaultCollection,
  VaultProfile,
} from './types/coin';
import {
  loadPreferences,
  savePreferences,
  type AppPreferences,
} from './types/preferences';
import { formatDateMint, summarizeEstate } from './utils/numismatics';
import {
  cascadeDeleteBatch,
  cascadeDeleteCollection,
  cascadeDeleteProfile,
  normalizeLegacyHierarchy,
  stripDemoData,
  summarizeDemoData,
} from './utils/vaultHierarchy';

const LOCAL_PROFILES_KEY = 'assay_ledger_profiles_v2';
const LOCAL_COLLECTIONS_KEY = 'assay_ledger_collections_v2';
const LOCAL_BATCHES_KEY = 'assay_ledger_batches_v1';
const LOCAL_COINS_KEY = 'assay_ledger_coins_v1';
const LOCAL_DEMO_CLEARED_KEY = 'assay_ledger_demo_cleared_v1';

function readStoredArray<T>(key: string): T[] | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

function loadInitialLocalVault(): {
  profiles: VaultProfile[];
  collections: VaultCollection[];
  batches: ArchiveBatch[];
  coins: CoinRecord[];
} {
  const demoCleared = (() => {
    try {
      return window.localStorage.getItem(LOCAL_DEMO_CLEARED_KEY) === 'true';
    } catch {
      return false;
    }
  })();

  const storedProfiles = readStoredArray<VaultProfile>(LOCAL_PROFILES_KEY);
  const storedCollections = readStoredArray<VaultCollection>(LOCAL_COLLECTIONS_KEY);
  const storedBatches = readStoredArray<ArchiveBatch>(LOCAL_BATCHES_KEY);
  const storedCoins = readStoredArray<CoinRecord>(LOCAL_COINS_KEY);

  // If user has cleared demo data or already has any persisted local keys, respect exact saved arrays (including [])
  const hasAnySavedKey =
    demoCleared ||
    storedProfiles !== null ||
    storedCollections !== null ||
    storedBatches !== null ||
    storedCoins !== null;

  if (!hasAnySavedKey) {
    return {
      profiles: INITIAL_PROFILES,
      collections: INITIAL_COLLECTIONS,
      batches: INITIAL_BATCHES,
      coins: INITIAL_SEED_COINS,
    };
  }

  const normalized = normalizeLegacyHierarchy(
    storedProfiles ?? [],
    storedCollections ?? [],
    storedBatches ?? [],
    'local'
  );

  return {
    profiles: normalized.profiles,
    collections: normalized.collections,
    batches: normalized.batches,
    coins: storedCoins ?? [],
  };
}

export default function App() {
  const initialLocal = useMemo(() => loadInitialLocalVault(), []);

  // Portfolio Dashboard is the first landing view
  const [activeTab, setActiveTab] = useState<ActiveTab>('portfolio');
  const [optionsOpen, setOptionsOpen] = useState<boolean>(false);
  const [preferences, setPreferences] = useState<AppPreferences>(() => loadPreferences());

  // Local-first hierarchy state (respects empty [] cleanly once demo data is cleared)
  const [localProfiles, setLocalProfiles] = useState<VaultProfile[]>(() => initialLocal.profiles);
  const [localCollections, setLocalCollections] = useState<VaultCollection[]>(
    () => initialLocal.collections
  );
  const [localBatches, setLocalBatches] = useState<ArchiveBatch[]>(() => initialLocal.batches);
  const [localCoins, setLocalCoins] = useState<CoinRecord[]>(() => initialLocal.coins);
  const [demoClearedMessage, setDemoClearedMessage] = useState<string | null>(null);

  // Firebase Cloud Sync state
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [cloudProfiles, setCloudProfiles] = useState<VaultProfile[]>([]);
  const [cloudCollections, setCloudCollections] = useState<VaultCollection[]>([]);
  const [cloudBatches, setCloudBatches] = useState<ArchiveBatch[]>([]);
  const [cloudCoins, setCloudCoins] = useState<CoinRecord[]>([]);
  const [hasLoadedCloud, setHasLoadedCloud] = useState<boolean>(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'local' | 'synced' | 'syncing'>('local');
  const [cloudError, setCloudError] = useState<string | null>(null);

  // Active batch & navigation focus state
  const [activeBatchId, setActiveBatchId] = useState<string>(() => initialLocal.batches[0]?.id ?? '');
  const [sessionLoggedCount, setSessionLoggedCount] = useState<number>(0);
  const [lastLoggedId, setLastLoggedId] = useState<string | null>(null);
  const [lastLoggedLabel, setLastLoggedLabel] = useState<string | null>(null);
  const [smartMatchSeed, setSmartMatchSeed] = useState<SmartMatchSeedRequest | null>(null);
  const [scannerPrefill, setScannerPrefill] = useState<ScannerPrefillTarget | null>(null);
  const [ledgerFocusCoinId, setLedgerFocusCoinId] = useState<string | null>(null);
  const [ledgerInitialScope, setLedgerInitialScope] = useState<{
    profileId?: string;
    collectionId?: string;
    batchId?: string;
  } | null>(null);

  const hasCloudRecords =
    cloudProfiles.length > 0 ||
    cloudCollections.length > 0 ||
    cloudBatches.length > 0 ||
    cloudCoins.length > 0;
  const useCloudData = Boolean(user && hasLoadedCloud && hasCloudRecords);

  const normalizedCloud = useMemo(
    () =>
      normalizeLegacyHierarchy(
        cloudProfiles,
        cloudCollections,
        cloudBatches,
        user?.uid ?? 'local'
      ),
    [cloudProfiles, cloudCollections, cloudBatches, user?.uid]
  );

  const profiles = useCloudData ? normalizedCloud.profiles : localProfiles;
  const collections = useCloudData ? normalizedCloud.collections : localCollections;
  const batches = useCloudData ? normalizedCloud.batches : localBatches;
  const coins = useCloudData ? cloudCoins : localCoins;

  const demoSummary = useMemo(
    () => summarizeDemoData({ profiles, collections, batches, coins }),
    [profiles, collections, batches, coins]
  );

  // Apply selected visual theme, PWA status-bar theme-color & scanline toggle
  useEffect(() => {
    document.documentElement.dataset.theme = preferences.theme;
    document.documentElement.dataset.scanlines = preferences.crtScanlines ? 'on' : 'off';
    const themeColorByTheme: Record<AppPreferences['theme'], string> = {
      amber: '#091124',
      ivory: '#F5F1E8',
      emerald: '#051914',
      cobalt: '#120B2B',
    };
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', themeColorByTheme[preferences.theme] ?? '#091124');
    }
    savePreferences(preferences);
  }, [preferences]);

  const handleUpdatePreferences = useCallback((patch: Partial<AppPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  // Always start cleanly at the top when switching views
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeTab]);

  // Persist local hierarchy state (empty arrays are preserved faithfully!)
  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(localProfiles));
      window.localStorage.setItem(LOCAL_COLLECTIONS_KEY, JSON.stringify(localCollections));
      window.localStorage.setItem(LOCAL_BATCHES_KEY, JSON.stringify(localBatches));
    } catch {
      // Ignore storage quota errors
    }
  }, [localProfiles, localCollections, localBatches]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_COINS_KEY, JSON.stringify(localCoins));
    } catch {
      const compact = localCoins.map(({ localImageUrl: _img, ...rest }) => rest);
      try {
        window.localStorage.setItem(LOCAL_COINS_KEY, JSON.stringify(compact));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [localCoins]);

  // Keep activeBatchId valid when batches change
  useEffect(() => {
    if (batches.length === 0) {
      if (activeBatchId !== '') setActiveBatchId('');
      return;
    }
    if (!batches.some((b) => b.id === activeBatchId)) {
      setActiveBatchId(batches[0].id);
    }
  }, [batches, activeBatchId]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setCloudProfiles([]);
        setCloudCollections([]);
        setCloudBatches([]);
        setCloudCoins([]);
        setHasLoadedCloud(false);
        setCloudSyncStatus('local');
      }
    });
    return unsub;
  }, []);

  // Firestore real-time subscription (gated on authReady + uid)
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    setCloudSyncStatus('syncing');
    setCloudError(null);
    const unsub = subscribeToUserArchive(uid, {
      onProfiles: (next) => {
        setCloudProfiles(next);
        setHasLoadedCloud(true);
        setCloudSyncStatus('synced');
      },
      onCollections: (next) => {
        setCloudCollections(next);
        setHasLoadedCloud(true);
        setCloudSyncStatus('synced');
      },
      onBatches: (next) => {
        setCloudBatches(next);
        setHasLoadedCloud(true);
        setCloudSyncStatus('synced');
      },
      onCoins: (next) => {
        setCloudCoins(next);
        setHasLoadedCloud(true);
        setCloudSyncStatus('synced');
      },
    });
    return unsub;
  }, [authReady, uid]);

  // Latest state ref for cloud push
  const stateRef = useRef({ profiles, collections, batches, coins });
  stateRef.current = { profiles, collections, batches, coins };

  const handleSignInCloud = useCallback(async () => {
    setCloudError(null);
    setCloudSyncStatus('syncing');
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setCloudSyncStatus('local');
      setCloudError(
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or blocked by popup settings.'
      );
    }
  }, []);

  const handleSignOutCloud = useCallback(async () => {
    setCloudError(null);
    try {
      await signOutUser();
    } catch (err: unknown) {
      setCloudError(err instanceof Error ? err.message : 'Could not sign out.');
    }
  }, []);

  const handleSyncLocalToCloud = useCallback(async () => {
    if (!user) return;
    setCloudError(null);
    setCloudSyncStatus('syncing');
    try {
      await importArchiveToCloud(
        user,
        localProfiles,
        localCollections,
        localBatches,
        localCoins
      );
      setCloudSyncStatus('synced');
    } catch (err: unknown) {
      setCloudSyncStatus('local');
      setCloudError(err instanceof Error ? err.message : 'Cloud archive import failed.');
    }
  }, [user, localProfiles, localCollections, localBatches, localCoins]);

  // --- Hierarchy CRUD Actions ---
  const handleCreateProfile = useCallback(
    (name: string, relationshipNote: string) => {
      const now = new Date().toISOString();
      const newProfile: VaultProfile = {
        id: `profile_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid ?? 'local',
        name,
        relationshipNote,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };
      setLocalProfiles((prev) => [...prev, newProfile]);
      setDemoClearedMessage(null);

      if (user) {
        void (async () => {
          try {
            await ensureUserProfile(user);
            await createCloudProfile(user.uid, newProfile);
          } catch (err: unknown) {
            setCloudError(err instanceof Error ? err.message : 'Could not save profile to cloud.');
          }
        })();
      }
    },
    [user]
  );

  const handleCreateCollection = useCallback(
    (profileId: string, name: string, description: string) => {
      const now = new Date().toISOString();
      const newColl: VaultCollection = {
        id: `coll_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid ?? 'local',
        profileId,
        name,
        description,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };
      setLocalCollections((prev) => [...prev, newColl]);

      if (user) {
        const parentProfile = stateRef.current.profiles.find((p) => p.id === profileId);
        void (async () => {
          try {
            await ensureUserProfile(user);
            if (parentProfile && !cloudProfiles.some((p) => p.id === parentProfile.id)) {
              await createCloudProfile(user.uid, parentProfile);
            }
            await createCloudCollection(user.uid, newColl);
          } catch (err: unknown) {
            setCloudError(
              err instanceof Error ? err.message : 'Could not save collection to cloud.'
            );
          }
        })();
      }
    },
    [user, cloudProfiles]
  );

  const handleCreateBatch = useCallback(
    (
      profileId: string,
      collectionId: string,
      name: string,
      locationNote: string,
      defaultSeries: CoinSeriesId
    ) => {
      const now = new Date().toISOString();
      const newBatch: ArchiveBatch = {
        id: `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid ?? 'local',
        profileId,
        collectionId,
        name,
        locationNote,
        defaultSeries,
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };
      setLocalBatches((prev) => [...prev, newBatch]);
      setActiveBatchId(newBatch.id);

      if (user) {
        const parentProfile = stateRef.current.profiles.find((p) => p.id === profileId);
        const parentColl = stateRef.current.collections.find((c) => c.id === collectionId);
        void (async () => {
          try {
            await ensureUserProfile(user);
            if (parentProfile && !cloudProfiles.some((p) => p.id === parentProfile.id)) {
              await createCloudProfile(user.uid, parentProfile);
            }
            if (parentColl && !cloudCollections.some((c) => c.id === parentColl.id)) {
              await createCloudCollection(user.uid, parentColl);
            }
            await createCloudBatch(user.uid, newBatch);
          } catch (err: unknown) {
            setCloudError(err instanceof Error ? err.message : 'Could not save box to cloud.');
          }
        })();
      }
    },
    [user, cloudProfiles, cloudCollections]
  );

  const handleQuickStartVault = useCallback((): string => {
    const now = new Date().toISOString();
    const ownerId = user?.uid ?? 'local';
    const stamp = Date.now();
    const starterProfile: VaultProfile = {
      id: `profile_${stamp}_main`,
      ownerId,
      name: 'Papa & Mimi',
      relationshipNote: 'Grandparents’ heirloom coin vault',
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    };
    const starterCollection: VaultCollection = {
      id: `coll_${stamp}_main`,
      ownerId,
      profileId: starterProfile.id,
      name: 'Main Collection',
      description: 'Safe deposit boxes, albums, and rolls',
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    };
    const starterBatch: ArchiveBatch = {
      id: `batch_${stamp}_box1`,
      ownerId,
      profileId: starterProfile.id,
      collectionId: starterCollection.id,
      name: 'Box #1',
      locationNote: 'First physical coin container',
      defaultSeries: 'morgan_dollar',
      isDemo: false,
      createdAt: now,
      updatedAt: now,
    };

    setLocalProfiles((prev) => [...prev, starterProfile]);
    setLocalCollections((prev) => [...prev, starterCollection]);
    setLocalBatches((prev) => [...prev, starterBatch]);
    setActiveBatchId(starterBatch.id);
    setDemoClearedMessage(null);

    if (user) {
      void (async () => {
        try {
          await ensureUserProfile(user);
          await createCloudProfile(user.uid, starterProfile);
          await createCloudCollection(user.uid, starterCollection);
          await createCloudBatch(user.uid, starterBatch);
        } catch (err: unknown) {
          setCloudError(err instanceof Error ? err.message : 'Could not sync starter vault.');
        }
      })();
    }

    return starterBatch.id;
  }, [user]);

  const handleDeleteProfile = useCallback(
    (profileId: string) => {
      const localResult = cascadeDeleteProfile(
        {
          profiles: localProfiles,
          collections: localCollections,
          batches: localBatches,
          coins: localCoins,
        },
        profileId
      );
      setLocalProfiles(localResult.next.profiles);
      setLocalCollections(localResult.next.collections);
      setLocalBatches(localResult.next.batches);
      setLocalCoins(localResult.next.coins);

      if (user) {
        const cloudResult = cascadeDeleteProfile(
          {
            profiles: stateRef.current.profiles,
            collections: stateRef.current.collections,
            batches: stateRef.current.batches,
            coins: stateRef.current.coins,
          },
          profileId
        );
        void deleteCloudHierarchyDocs(user.uid, {
          profileIds: [profileId],
          collectionIds: cloudResult.removedCollectionIds,
          batchIds: cloudResult.removedBatchIds,
          coinIds: cloudResult.removedCoinIds,
        }).catch((err: unknown) => {
          setCloudError(err instanceof Error ? err.message : 'Could not delete cloud profile.');
        });
      }
    },
    [localProfiles, localCollections, localBatches, localCoins, user]
  );

  const handleDeleteCollection = useCallback(
    (collectionId: string) => {
      const localResult = cascadeDeleteCollection(
        {
          profiles: localProfiles,
          collections: localCollections,
          batches: localBatches,
          coins: localCoins,
        },
        collectionId
      );
      setLocalCollections(localResult.next.collections);
      setLocalBatches(localResult.next.batches);
      setLocalCoins(localResult.next.coins);

      if (user) {
        const cloudResult = cascadeDeleteCollection(
          {
            profiles: stateRef.current.profiles,
            collections: stateRef.current.collections,
            batches: stateRef.current.batches,
            coins: stateRef.current.coins,
          },
          collectionId
        );
        void deleteCloudHierarchyDocs(user.uid, {
          collectionIds: [collectionId],
          batchIds: cloudResult.removedBatchIds,
          coinIds: cloudResult.removedCoinIds,
        }).catch((err: unknown) => {
          setCloudError(err instanceof Error ? err.message : 'Could not delete cloud collection.');
        });
      }
    },
    [localProfiles, localCollections, localBatches, localCoins, user]
  );

  const handleDeleteBatch = useCallback(
    (batchId: string) => {
      const localResult = cascadeDeleteBatch(
        {
          profiles: localProfiles,
          collections: localCollections,
          batches: localBatches,
          coins: localCoins,
        },
        batchId
      );
      setLocalBatches(localResult.next.batches);
      setLocalCoins(localResult.next.coins);

      if (user) {
        const cloudResult = cascadeDeleteBatch(
          {
            profiles: stateRef.current.profiles,
            collections: stateRef.current.collections,
            batches: stateRef.current.batches,
            coins: stateRef.current.coins,
          },
          batchId
        );
        void deleteCloudHierarchyDocs(user.uid, {
          batchIds: [batchId],
          coinIds: cloudResult.removedCoinIds,
        }).catch((err: unknown) => {
          setCloudError(err instanceof Error ? err.message : 'Could not delete cloud box.');
        });
      }
    },
    [localProfiles, localCollections, localBatches, localCoins, user]
  );

  // --- Clear All Demo Data (Preserves Real User Items & Persists Clean Empty State) ---
  const handleClearDemoData = useCallback(() => {
    try {
      window.localStorage.setItem(LOCAL_DEMO_CLEARED_KEY, 'true');
    } catch {
      // Ignore storage error
    }

    const localRes = stripDemoData({
      profiles: localProfiles,
      collections: localCollections,
      batches: localBatches,
      coins: localCoins,
    });
    setLocalProfiles(localRes.next.profiles);
    setLocalCollections(localRes.next.collections);
    setLocalBatches(localRes.next.batches);
    setLocalCoins(localRes.next.coins);
    setActiveBatchId(localRes.next.batches[0]?.id ?? '');
    setLastLoggedId(null);
    setLastLoggedLabel(null);
    setDemoClearedMessage(
      localRes.next.coins.length > 0
        ? 'All demo data cleared — your real coins and boxes were kept safe.'
        : 'All demo data cleared — your vault is completely clean and ready for your real coins.'
    );

    if (user) {
      const cloudRes = stripDemoData({
        profiles: stateRef.current.profiles,
        collections: stateRef.current.collections,
        batches: stateRef.current.batches,
        coins: stateRef.current.coins,
      });
      void deleteCloudHierarchyDocs(user.uid, cloudRes.removedIds).catch((err: unknown) => {
        setCloudError(err instanceof Error ? err.message : 'Could not clear cloud demo data.');
      });
    }
  }, [localProfiles, localCollections, localBatches, localCoins, user]);

  const handleLoadSampleDemo = useCallback(() => {
    try {
      window.localStorage.removeItem(LOCAL_DEMO_CLEARED_KEY);
    } catch {
      // Ignore storage error
    }
    setLocalProfiles(INITIAL_PROFILES);
    setLocalCollections(INITIAL_COLLECTIONS);
    setLocalBatches(INITIAL_BATCHES);
    setLocalCoins(INITIAL_SEED_COINS);
    setActiveBatchId(INITIAL_BATCHES[0].id);
    setDemoClearedMessage(null);
  }, []);

  // --- Coin Logging & Editing ---
  const handleLogCoin = useCallback(
    (payload: Omit<CoinRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const now = new Date().toISOString();
      const id = `coin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const record: CoinRecord = {
        ...payload,
        id,
        ownerId: user?.uid ?? 'local',
        isDemo: false,
        createdAt: now,
        updatedAt: now,
      };

      setLocalCoins((prev) => [record, ...prev]);
      setSessionLoggedCount((c) => c + record.quantity);
      setLastLoggedId(id);
      const spec = COIN_SERIES_MAP[record.series];
      setLastLoggedLabel(
        `${formatDateMint(record.year, record.mintMark)} ${spec?.shortName ?? record.series}${
          record.quantity > 1 ? ` (×${record.quantity})` : ''
        }`
      );

      if (user) {
        const activeBatch = stateRef.current.batches.find((b) => b.id === record.batchId);
        const parentColl = activeBatch
          ? stateRef.current.collections.find((c) => c.id === activeBatch.collectionId)
          : undefined;
        const parentProfile = activeBatch
          ? stateRef.current.profiles.find((p) => p.id === activeBatch.profileId)
          : undefined;

        void (async () => {
          try {
            await ensureUserProfile(user);
            if (parentProfile && !cloudProfiles.some((p) => p.id === parentProfile.id)) {
              await createCloudProfile(user.uid, parentProfile);
            }
            if (parentColl && !cloudCollections.some((c) => c.id === parentColl.id)) {
              await createCloudCollection(user.uid, parentColl);
            }
            if (activeBatch && !cloudBatches.some((b) => b.id === activeBatch.id)) {
              await createCloudBatch(user.uid, activeBatch);
            }
            await createCloudCoin(user.uid, record);
          } catch (err: unknown) {
            setCloudError(err instanceof Error ? err.message : 'Could not sync coin to cloud.');
          }
        })();
      }
    },
    [user, cloudProfiles, cloudCollections, cloudBatches]
  );

  const handleUndoLastLog = useCallback(() => {
    if (!lastLoggedId) return;
    const target = coins.find((c) => c.id === lastLoggedId);
    setLocalCoins((prev) => prev.filter((c) => c.id !== lastLoggedId));
    if (target) {
      setSessionLoggedCount((c) => Math.max(0, c - target.quantity));
    }
    if (user) {
      void deleteCloudCoin(user.uid, lastLoggedId).catch(() => {});
    }
    setLastLoggedId(null);
    setLastLoggedLabel(null);
  }, [lastLoggedId, coins, user]);

  const handleUpdateCoin = useCallback(
    (updated: CoinRecord) => {
      const stamped = { ...updated, updatedAt: new Date().toISOString() };
      setLocalCoins((prev) => prev.map((c) => (c.id === updated.id ? stamped : c)));
      if (user && cloudCoins.some((c) => c.id === updated.id)) {
        void updateCloudCoinDetails(user.uid, stamped).catch((err: unknown) => {
          setCloudError(err instanceof Error ? err.message : 'Could not update cloud record.');
        });
      }
    },
    [user, cloudCoins]
  );

  const handleDeleteCoin = useCallback(
    (coinId: string) => {
      setLocalCoins((prev) => prev.filter((c) => c.id !== coinId));
      if (user && cloudCoins.some((c) => c.id === coinId)) {
        void deleteCloudCoin(user.uid, coinId).catch((err: unknown) => {
          setCloudError(err instanceof Error ? err.message : 'Could not delete cloud record.');
        });
      }
    },
    [user, cloudCoins]
  );

  const handleImportBackup = useCallback(
    (payload: {
      profiles?: VaultProfile[];
      collections?: VaultCollection[];
      batches: ArchiveBatch[];
      coins: CoinRecord[];
    }) => {
      const normalized = normalizeLegacyHierarchy(
        payload.profiles ?? [],
        payload.collections ?? [],
        payload.batches,
        user?.uid ?? 'local'
      );
      setLocalProfiles(normalized.profiles);
      setLocalCollections(normalized.collections);
      setLocalBatches(normalized.batches);
      setLocalCoins(payload.coins);
      setActiveBatchId(normalized.batches[0]?.id ?? '');
    },
    [user?.uid]
  );

  const summary = useMemo(
    () => summarizeEstate(coins, preferences.silverSpotUsd),
    [coins, preferences.silverSpotUsd]
  );

  return (
    <div className="min-h-screen text-[#F1F5F9] flex flex-col">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        totalPieces={summary.totalPieces}
        sleeperCount={summary.sleeperPieces + summary.needsMacroPieces}
        onPrimaryScanClick={() => {
          setActiveTab('scanner');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenOptions={() => setOptionsOpen(true)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        {activeTab === 'portfolio' && (
          <PortfolioDashboardView
            profiles={profiles}
            collections={collections}
            batches={batches}
            coins={coins}
            demoSummary={demoSummary}
            demoClearedMessage={demoClearedMessage}
            onClearDemoData={handleClearDemoData}
            onLoadSampleDemo={handleLoadSampleDemo}
            onQuickStartVault={handleQuickStartVault}
            onCreateProfile={handleCreateProfile}
            onDeleteProfile={handleDeleteProfile}
            onCreateCollection={handleCreateCollection}
            onDeleteCollection={handleDeleteCollection}
            onCreateBatch={handleCreateBatch}
            onDeleteBatch={handleDeleteBatch}
            preferences={preferences}
            onChangeTheme={(theme) => handleUpdatePreferences({ theme })}
            onOpenOptions={() => setOptionsOpen(true)}
            onStartScanning={(batchId) => {
              if (batchId) setActiveBatchId(batchId);
              setActiveTab('scanner');
            }}
            onOpenLedger={(scope) => {
              if (scope) setLedgerInitialScope(scope);
              setActiveTab('ledger');
            }}
            onInspectCoin={(coinId) => {
              setLedgerFocusCoinId(coinId);
              setActiveTab('ledger');
            }}
            onOpenSmartMatch={() => setActiveTab('match')}
            cloudUserName={user?.displayName || null}
            cloudSyncStatus={cloudSyncStatus}
            cloudError={cloudError}
            onSignInCloud={handleSignInCloud}
            onSignOutCloud={handleSignOutCloud}
            onSyncLocalToCloud={handleSyncLocalToCloud}
          />
        )}

        {activeTab === 'scanner' && (
          <BatchScannerView
            profiles={profiles}
            collections={collections}
            batches={batches}
            activeBatchId={activeBatchId}
            onSelectBatch={setActiveBatchId}
            onCreateBatch={handleCreateBatch}
            onQuickStartVault={handleQuickStartVault}
            onLogCoin={handleLogCoin}
            onUndoLastLog={handleUndoLastLog}
            canUndo={Boolean(lastLoggedId)}
            sessionLoggedCount={sessionLoggedCount}
            lastLoggedLabel={lastLoggedLabel}
            cloudUserLabel={user?.displayName || null}
            isSyncingCloud={cloudSyncStatus === 'syncing'}
            onSignInCloud={handleSignInCloud}
            onOpenSummary={() => setActiveTab('portfolio')}
            defaultRollQty={preferences.defaultRollQty}
            prefillTarget={scannerPrefill}
            onConsumePrefillTarget={() => setScannerPrefill(null)}
            onSmartMatchImage={(imageUrl, label) => {
              setSmartMatchSeed({
                id: `seed_${Date.now()}`,
                imageUrl,
                imageLabel: label,
                autoRun: true,
              });
              setActiveTab('match');
            }}
          />
        )}

        {activeTab === 'match' && (
          <SmartMatchView
            coins={coins}
            batches={batches}
            seedRequest={smartMatchSeed}
            onConsumeSeedRequest={() => setSmartMatchSeed(null)}
            onInspectCoinInLedger={(coinId) => {
              setLedgerFocusCoinId(coinId);
              setActiveTab('ledger');
            }}
            onLoadInScanner={(target) => {
              setScannerPrefill(target);
              setActiveTab('scanner');
            }}
          />
        )}

        {activeTab === 'ledger' && (
          <TroveLedgerView
            profiles={profiles}
            collections={collections}
            coins={coins}
            batches={batches}
            demoSummary={demoSummary}
            onClearDemoData={handleClearDemoData}
            onUpdateCoin={handleUpdateCoin}
            onDeleteCoin={handleDeleteCoin}
            onGoToScanner={() => setActiveTab('scanner')}
            onGoToPortfolio={() => setActiveTab('portfolio')}
            initialScope={ledgerInitialScope}
            onConsumeInitialScope={() => setLedgerInitialScope(null)}
            initialSelectedCoinId={ledgerFocusCoinId}
            onConsumeInitialSelectedCoin={() => setLedgerFocusCoinId(null)}
            compactLedger={preferences.compactLedger}
            onOpenSmartMatch={(queryText, imageUrl, imageLabel) => {
              setSmartMatchSeed({
                id: `seed_${Date.now()}`,
                queryText,
                imageUrl,
                imageLabel,
                autoRun: Boolean(queryText || imageUrl),
              });
              setActiveTab('match');
            }}
          />
        )}

        {activeTab === 'guide' && <SleeperGuideView />}
      </main>

      <OptionsDrawer
        isOpen={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        preferences={preferences}
        onUpdatePreferences={handleUpdatePreferences}
        profiles={profiles}
        collections={collections}
        coins={coins}
        batches={batches}
        demoSummary={demoSummary}
        onImportBackup={handleImportBackup}
        onClearDemoData={handleClearDemoData}
        onResetSampleData={handleLoadSampleDemo}
      />
      <OfflineIndicator />
    </div>
  );
}
