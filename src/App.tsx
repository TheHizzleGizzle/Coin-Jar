import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { BatchScannerView } from './components/BatchScannerView';
import { EstateSummaryView } from './components/EstateSummaryView';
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
  INITIAL_SEED_COINS,
} from './data/numismaticCatalog';
import {
  auth,
  createCloudBatch,
  createCloudCoin,
  deleteCloudCoin,
  ensureUserProfile,
  importArchiveToCloud,
  signInWithGoogle,
  signOutUser,
  subscribeToUserArchive,
  updateCloudCoinDetails,
} from './lib/firebase';
import type { ArchiveBatch, CoinRecord, CoinSeriesId } from './types/coin';
import { formatDateMint, summarizeEstate } from './utils/numismatics';

const LOCAL_COINS_KEY = 'assay_ledger_coins_v1';
const LOCAL_BATCHES_KEY = 'assay_ledger_batches_v1';

function loadLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('scanner');

  // Local-first catalog state (works immediately without requiring login)
  const [localBatches, setLocalBatches] = useState<ArchiveBatch[]>(() =>
    loadLocalJson<ArchiveBatch[]>(LOCAL_BATCHES_KEY, INITIAL_BATCHES)
  );
  const [localCoins, setLocalCoins] = useState<CoinRecord[]>(() =>
    loadLocalJson<CoinRecord[]>(LOCAL_COINS_KEY, INITIAL_SEED_COINS)
  );

  // Firebase Cloud Sync state
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [user, setUser] = useState<User | null>(null);
  const [cloudBatches, setCloudBatches] = useState<ArchiveBatch[]>([]);
  const [cloudCoins, setCloudCoins] = useState<CoinRecord[]>([]);
  const [hasLoadedCloud, setHasLoadedCloud] = useState<boolean>(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'local' | 'synced' | 'syncing'>('local');
  const [cloudError, setCloudError] = useState<string | null>(null);

  // Active batch & rapid session tracking
  const [activeBatchId, setActiveBatchId] = useState<string>(() => localBatches[0]?.id ?? INITIAL_BATCHES[0].id);
  const [sessionLoggedCount, setSessionLoggedCount] = useState<number>(0);
  const [lastLoggedId, setLastLoggedId] = useState<string | null>(null);
  const [lastLoggedLabel, setLastLoggedLabel] = useState<string | null>(null);
  const [smartMatchSeed, setSmartMatchSeed] = useState<SmartMatchSeedRequest | null>(null);
  const [scannerPrefill, setScannerPrefill] = useState<ScannerPrefillTarget | null>(null);
  const [ledgerFocusCoinId, setLedgerFocusCoinId] = useState<string | null>(null);

  const useCloudData = Boolean(user && hasLoadedCloud && (cloudBatches.length > 0 || cloudCoins.length > 0));
  const batches = useCloudData ? cloudBatches : localBatches;
  const coins = useCloudData ? cloudCoins : localCoins;

  // Always start cleanly at the top when switching views
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeTab]);

  // Persist local state
  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_BATCHES_KEY, JSON.stringify(localBatches));
    } catch {
      // Ignore storage quota errors
    }
  }, [localBatches]);

  useEffect(() => {
    try {
      // Strip transient local data URLs only if storage overflows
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

  // Keep activeBatchId valid if batches change
  useEffect(() => {
    if (batches.length > 0 && !batches.some((b) => b.id === activeBatchId)) {
      setActiveBatchId(batches[0].id);
    }
  }, [batches, activeBatchId]);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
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
    const unsub = subscribeToUserArchive(
      uid,
      (nextBatches) => {
        setCloudBatches(nextBatches);
        setHasLoadedCloud(true);
        setCloudSyncStatus('synced');
      },
      (nextCoins) => {
        setCloudCoins(nextCoins);
        setHasLoadedCloud(true);
        setCloudSyncStatus('synced');
      }
    );
    return unsub;
  }, [authReady, uid]);

  // Keep a ref to latest local records for explicit cloud import
  const localRef = useRef({ localBatches, localCoins });
  localRef.current = { localBatches, localCoins };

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
      await importArchiveToCloud(user, localRef.current.localBatches, localRef.current.localCoins);
      setCloudSyncStatus('synced');
    } catch (err: unknown) {
      setCloudSyncStatus('local');
      setCloudError(err instanceof Error ? err.message : 'Cloud archive import failed.');
    }
  }, [user]);

  const handleCreateBatch = useCallback(
    (name: string, locationNote: string, defaultSeries: CoinSeriesId) => {
      const now = new Date().toISOString();
      const newBatch: ArchiveBatch = {
        id: `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid ?? 'local',
        name,
        locationNote,
        defaultSeries,
        createdAt: now,
        updatedAt: now,
      };
      setLocalBatches((prev) => [...prev, newBatch]);
      setActiveBatchId(newBatch.id);

      if (user) {
        void (async () => {
          try {
            await ensureUserProfile(user);
            await createCloudBatch(user.uid, newBatch);
          } catch (err: unknown) {
            setCloudError(err instanceof Error ? err.message : 'Could not save box to cloud.');
          }
        })();
      }
    },
    [user]
  );

  const handleLogCoin = useCallback(
    (payload: Omit<CoinRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      const now = new Date().toISOString();
      const id = `coin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const record: CoinRecord = {
        ...payload,
        id,
        ownerId: user?.uid ?? 'local',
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
        const activeBatch = batches.find((b) => b.id === record.batchId);
        void (async () => {
          try {
            await ensureUserProfile(user);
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
    [user, batches, cloudBatches]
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

  const summary = useMemo(() => summarizeEstate(coins), [coins]);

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
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        {activeTab === 'scanner' && (
          <BatchScannerView
            batches={batches}
            activeBatchId={activeBatchId}
            onSelectBatch={setActiveBatchId}
            onCreateBatch={handleCreateBatch}
            onLogCoin={handleLogCoin}
            onUndoLastLog={handleUndoLastLog}
            canUndo={Boolean(lastLoggedId)}
            sessionLoggedCount={sessionLoggedCount}
            lastLoggedLabel={lastLoggedLabel}
            cloudUserLabel={user?.displayName || null}
            isSyncingCloud={cloudSyncStatus === 'syncing'}
            onSignInCloud={handleSignInCloud}
            onOpenSummary={() => setActiveTab('summary')}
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
            coins={coins}
            batches={batches}
            onUpdateCoin={handleUpdateCoin}
            onDeleteCoin={handleDeleteCoin}
            onGoToScanner={() => setActiveTab('scanner')}
            initialSelectedCoinId={ledgerFocusCoinId}
            onConsumeInitialSelectedCoin={() => setLedgerFocusCoinId(null)}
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

        {activeTab === 'summary' && (
          <EstateSummaryView
            coins={coins}
            batches={batches}
            cloudUserName={user?.displayName || null}
            cloudSyncStatus={cloudSyncStatus}
            cloudError={cloudError}
            onSignInCloud={handleSignInCloud}
            onSignOutCloud={handleSignOutCloud}
            onSyncLocalToCloud={handleSyncLocalToCloud}
            onOpenLedgerFilter={() => setActiveTab('ledger')}
          />
        )}
      </main>
    </div>
  );
}
