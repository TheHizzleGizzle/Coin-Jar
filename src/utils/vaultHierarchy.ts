import {
  INITIAL_BATCHES,
  INITIAL_COLLECTIONS,
  INITIAL_PROFILES,
  INITIAL_SEED_COINS,
} from '../data/numismaticCatalog';
import type {
  ArchiveBatch,
  CoinRecord,
  VaultCollection,
  VaultProfile,
} from '../types/coin';

export interface VaultHierarchyState {
  profiles: VaultProfile[];
  collections: VaultCollection[];
  batches: ArchiveBatch[];
  coins: CoinRecord[];
}

export interface HierarchyScope {
  profileId?: string | null;
  collectionId?: string | null;
  batchId?: string | null;
}

const DEMO_PROFILE_IDS = new Set(INITIAL_PROFILES.map((p) => p.id));
const DEMO_COLLECTION_IDS = new Set(INITIAL_COLLECTIONS.map((c) => c.id));
const DEMO_BATCH_IDS = new Set(INITIAL_BATCHES.map((b) => b.id));
const DEMO_COIN_IDS = new Set(INITIAL_SEED_COINS.map((c) => c.id));

export function isDemoProfile(profile: Pick<VaultProfile, 'id' | 'isDemo'>): boolean {
  return profile.isDemo === true || (profile.isDemo !== false && DEMO_PROFILE_IDS.has(profile.id));
}

export function isDemoCollection(collection: Pick<VaultCollection, 'id' | 'isDemo'>): boolean {
  return (
    collection.isDemo === true ||
    (collection.isDemo !== false && DEMO_COLLECTION_IDS.has(collection.id))
  );
}

export function isDemoBatch(batch: Pick<ArchiveBatch, 'id' | 'isDemo'>): boolean {
  return batch.isDemo === true || (batch.isDemo !== false && DEMO_BATCH_IDS.has(batch.id));
}

export function isDemoCoin(coin: Pick<CoinRecord, 'id' | 'isDemo'>): boolean {
  return (
    coin.isDemo === true ||
    (coin.isDemo !== false && (DEMO_COIN_IDS.has(coin.id) || coin.id.startsWith('coin_seed_')))
  );
}

export interface DemoInventorySummary {
  profileCount: number;
  collectionCount: number;
  batchCount: number;
  coinLotCount: number;
  coinPieceCount: number;
  hasAny: boolean;
}

export function summarizeDemoData(state: VaultHierarchyState): DemoInventorySummary {
  const demoProfiles = state.profiles.filter(isDemoProfile);
  const demoCollections = state.collections.filter(isDemoCollection);
  const demoBatches = state.batches.filter(isDemoBatch);
  const demoCoins = state.coins.filter(isDemoCoin);
  const coinPieceCount = demoCoins.reduce((sum, c) => sum + Math.max(1, c.quantity || 1), 0);

  return {
    profileCount: demoProfiles.length,
    collectionCount: demoCollections.length,
    batchCount: demoBatches.length,
    coinLotCount: demoCoins.length,
    coinPieceCount,
    hasAny:
      demoProfiles.length > 0 ||
      demoCollections.length > 0 ||
      demoBatches.length > 0 ||
      demoCoins.length > 0,
  };
}

export interface StripDemoResult {
  next: VaultHierarchyState;
  removedIds: {
    profileIds: string[];
    collectionIds: string[];
    batchIds: string[];
    coinIds: string[];
  };
}

/**
 * Removes all demo coins, boxes, collections, and profiles while strictly preserving
 * any real user-logged coins and user-created containers. If a user logged a real coin
 * inside a demo box, that container chain is promoted to non-demo rather than orphaned.
 */
export function stripDemoData(state: VaultHierarchyState): StripDemoResult {
  const realCoins = state.coins.filter((c) => !isDemoCoin(c));
  const removedCoinIds = state.coins.filter(isDemoCoin).map((c) => c.id);

  const retainedBatchIds = new Set<string>(realCoins.map((c) => c.batchId));
  for (const b of state.batches) {
    if (!isDemoBatch(b)) retainedBatchIds.add(b.id);
  }

  const nextBatches: ArchiveBatch[] = [];
  const removedBatchIds: string[] = [];
  for (const b of state.batches) {
    if (retainedBatchIds.has(b.id)) {
      nextBatches.push(isDemoBatch(b) ? { ...b, isDemo: false } : b);
    } else {
      removedBatchIds.push(b.id);
    }
  }

  const retainedCollectionIds = new Set<string>(nextBatches.map((b) => b.collectionId));
  for (const c of state.collections) {
    if (!isDemoCollection(c)) retainedCollectionIds.add(c.id);
  }

  const nextCollections: VaultCollection[] = [];
  const removedCollectionIds: string[] = [];
  for (const c of state.collections) {
    if (retainedCollectionIds.has(c.id)) {
      nextCollections.push(isDemoCollection(c) ? { ...c, isDemo: false } : c);
    } else {
      removedCollectionIds.push(c.id);
    }
  }

  const retainedProfileIds = new Set<string>(nextCollections.map((c) => c.profileId));
  for (const p of state.profiles) {
    if (!isDemoProfile(p)) retainedProfileIds.add(p.id);
  }

  const nextProfiles: VaultProfile[] = [];
  const removedProfileIds: string[] = [];
  for (const p of state.profiles) {
    if (retainedProfileIds.has(p.id)) {
      nextProfiles.push(isDemoProfile(p) ? { ...p, isDemo: false } : p);
    } else {
      removedProfileIds.push(p.id);
    }
  }

  return {
    next: {
      profiles: nextProfiles,
      collections: nextCollections,
      batches: nextBatches,
      coins: realCoins,
    },
    removedIds: {
      profileIds: removedProfileIds,
      collectionIds: removedCollectionIds,
      batchIds: removedBatchIds,
      coinIds: removedCoinIds,
    },
  };
}

/**
 * Migrates any legacy flat ArchiveBatch array (missing profileId / collectionId) into
 * a consistent Profile -> Collection -> Box hierarchy without inventing data when empty.
 */
export function normalizeLegacyHierarchy(
  profiles: VaultProfile[],
  collections: VaultCollection[],
  batches: Array<Partial<ArchiveBatch> & Pick<ArchiveBatch, 'id' | 'ownerId' | 'name' | 'locationNote' | 'defaultSeries' | 'createdAt' | 'updatedAt'>>,
  ownerId = 'local'
): {
  profiles: VaultProfile[];
  collections: VaultCollection[];
  batches: ArchiveBatch[];
} {
  if (profiles.length === 0 && collections.length === 0 && batches.length === 0) {
    return { profiles: [], collections: [], batches: [] };
  }

  const nextProfiles = [...profiles];
  const nextCollections = [...collections];
  const now = new Date().toISOString();

  const needsFallback = batches.some((b) => !b.profileId || !b.collectionId);
  let fallbackProfileId = nextProfiles[0]?.id;
  let fallbackCollectionId = nextCollections[0]?.id;

  if (needsFallback) {
    const allBatchesDemo = batches.length > 0 && batches.every((b) => isDemoBatch(b));
    if (!fallbackProfileId) {
      const p: VaultProfile = allBatchesDemo
        ? { ...INITIAL_PROFILES[0], ownerId }
        : {
            id: 'profile_main_vault',
            ownerId,
            name: 'Papa & Mimi',
            relationshipNote: 'Primary family coin archive',
            isDemo: false,
            createdAt: now,
            updatedAt: now,
          };
      nextProfiles.push(p);
      fallbackProfileId = p.id;
    }

    if (!fallbackCollectionId) {
      const c: VaultCollection = allBatchesDemo
        ? { ...INITIAL_COLLECTIONS[0], ownerId, profileId: fallbackProfileId }
        : {
            id: 'coll_main_archive',
            ownerId,
            profileId: fallbackProfileId,
            name: 'Main Vault Collection',
            description: 'Default collection for organized coin boxes and rolls',
            isDemo: false,
            createdAt: now,
            updatedAt: now,
          };
      nextCollections.push(c);
      fallbackCollectionId = c.id;
    }
  }

  const collectionById = new Map(nextCollections.map((c) => [c.id, c]));
  const profileIds = new Set(nextProfiles.map((p) => p.id));

  const normalizedBatches: ArchiveBatch[] = batches.map((b) => {
    // Map known demo batch IDs cleanly if legacy localStorage lacked collectionId
    const seedMatch = INITIAL_BATCHES.find((sb) => sb.id === b.id);
    let collectionId = b.collectionId;
    if (!collectionId || !collectionById.has(collectionId)) {
      if (seedMatch && collectionById.has(seedMatch.collectionId)) {
        collectionId = seedMatch.collectionId;
      } else {
        collectionId = fallbackCollectionId ?? nextCollections[0]?.id ?? 'coll_main_archive';
      }
    }
    const parentCollection = collectionById.get(collectionId);
    let profileId = b.profileId;
    if (!profileId || !profileIds.has(profileId)) {
      profileId = parentCollection?.profileId ?? fallbackProfileId ?? nextProfiles[0]?.id ?? 'profile_main_vault';
    }

    return {
      id: b.id,
      ownerId: b.ownerId,
      profileId,
      collectionId,
      name: b.name,
      locationNote: b.locationNote,
      defaultSeries: b.defaultSeries,
      isDemo: b.isDemo ?? (seedMatch ? true : false),
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
    };
  });

  return {
    profiles: nextProfiles,
    collections: nextCollections,
    batches: normalizedBatches,
  };
}

export function cascadeDeleteBatch(
  state: VaultHierarchyState,
  batchId: string
): {
  next: VaultHierarchyState;
  removedCoinIds: string[];
} {
  const removedCoinIds = state.coins.filter((c) => c.batchId === batchId).map((c) => c.id);
  return {
    next: {
      profiles: state.profiles,
      collections: state.collections,
      batches: state.batches.filter((b) => b.id !== batchId),
      coins: state.coins.filter((c) => c.batchId !== batchId),
    },
    removedCoinIds,
  };
}

export function cascadeDeleteCollection(
  state: VaultHierarchyState,
  collectionId: string
): {
  next: VaultHierarchyState;
  removedBatchIds: string[];
  removedCoinIds: string[];
} {
  const removedBatchIds = state.batches
    .filter((b) => b.collectionId === collectionId)
    .map((b) => b.id);
  const removedBatchSet = new Set(removedBatchIds);
  const removedCoinIds = state.coins
    .filter((c) => removedBatchSet.has(c.batchId))
    .map((c) => c.id);

  return {
    next: {
      profiles: state.profiles,
      collections: state.collections.filter((c) => c.id !== collectionId),
      batches: state.batches.filter((b) => b.collectionId !== collectionId),
      coins: state.coins.filter((c) => !removedBatchSet.has(c.batchId)),
    },
    removedBatchIds,
    removedCoinIds,
  };
}

export function cascadeDeleteProfile(
  state: VaultHierarchyState,
  profileId: string
): {
  next: VaultHierarchyState;
  removedCollectionIds: string[];
  removedBatchIds: string[];
  removedCoinIds: string[];
} {
  const removedCollectionIds = state.collections
    .filter((c) => c.profileId === profileId)
    .map((c) => c.id);
  const removedCollectionSet = new Set(removedCollectionIds);
  const removedBatchIds = state.batches
    .filter((b) => b.profileId === profileId || removedCollectionSet.has(b.collectionId))
    .map((b) => b.id);
  const removedBatchSet = new Set(removedBatchIds);
  const removedCoinIds = state.coins
    .filter((c) => removedBatchSet.has(c.batchId))
    .map((c) => c.id);

  return {
    next: {
      profiles: state.profiles.filter((p) => p.id !== profileId),
      collections: state.collections.filter((c) => c.profileId !== profileId),
      batches: state.batches.filter((b) => !removedBatchSet.has(b.id)),
      coins: state.coins.filter((c) => !removedBatchSet.has(c.batchId)),
    },
    removedCollectionIds,
    removedBatchIds,
    removedCoinIds,
  };
}

export function getBatchHierarchyPath(
  batchId: string,
  profiles: VaultProfile[],
  collections: VaultCollection[],
  batches: ArchiveBatch[]
): {
  profile: VaultProfile | null;
  collection: VaultCollection | null;
  batch: ArchiveBatch | null;
  breadcrumb: string;
} {
  const batch = batches.find((b) => b.id === batchId) ?? null;
  if (!batch) {
    return { profile: null, collection: null, batch: null, breadcrumb: 'Unassigned' };
  }
  const collection = collections.find((c) => c.id === batch.collectionId) ?? null;
  const profile =
    profiles.find((p) => p.id === (collection?.profileId ?? batch.profileId)) ?? null;

  const parts = [profile?.name, collection?.name, batch.name].filter(Boolean) as string[];
  return {
    profile,
    collection,
    batch,
    breadcrumb: parts.join(' › '),
  };
}

export function filterCoinsByHierarchy(
  coins: CoinRecord[],
  batches: ArchiveBatch[],
  scope: HierarchyScope
): CoinRecord[] {
  const batchMap = new Map(batches.map((b) => [b.id, b]));
  return coins.filter((coin) => {
    if (scope.batchId && scope.batchId !== 'all') {
      return coin.batchId === scope.batchId;
    }
    const batch = batchMap.get(coin.batchId);
    if (scope.collectionId && scope.collectionId !== 'all') {
      return batch?.collectionId === scope.collectionId;
    }
    if (scope.profileId && scope.profileId !== 'all') {
      return batch?.profileId === scope.profileId;
    }
    return true;
  });
}
