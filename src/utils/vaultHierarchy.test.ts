import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_BATCHES,
  INITIAL_COLLECTIONS,
  INITIAL_PROFILES,
  INITIAL_SEED_COINS,
} from '../data/numismaticCatalog';
import type { ArchiveBatch, CoinRecord, VaultCollection, VaultProfile } from '../types/coin';
import {
  cascadeDeleteBatch,
  cascadeDeleteCollection,
  cascadeDeleteProfile,
  filterCoinsByHierarchy,
  getBatchHierarchyPath,
  normalizeLegacyHierarchy,
  stripDemoData,
  summarizeDemoData,
} from './vaultHierarchy';

test('summarizeDemoData detects seeded demo profiles, collections, boxes, and coins', () => {
  const summary = summarizeDemoData({
    profiles: INITIAL_PROFILES,
    collections: INITIAL_COLLECTIONS,
    batches: INITIAL_BATCHES,
    coins: INITIAL_SEED_COINS,
  });

  assert.equal(summary.hasAny, true);
  assert.equal(summary.profileCount, INITIAL_PROFILES.length);
  assert.equal(summary.collectionCount, INITIAL_COLLECTIONS.length);
  assert.equal(summary.batchCount, INITIAL_BATCHES.length);
  assert.equal(summary.coinLotCount, INITIAL_SEED_COINS.length);
  assert.ok(summary.coinPieceCount > 50);
});

test('stripDemoData wipes 100% of demo data when no real user records exist', () => {
  const result = stripDemoData({
    profiles: INITIAL_PROFILES,
    collections: INITIAL_COLLECTIONS,
    batches: INITIAL_BATCHES,
    coins: INITIAL_SEED_COINS,
  });

  assert.equal(result.next.profiles.length, 0);
  assert.equal(result.next.collections.length, 0);
  assert.equal(result.next.batches.length, 0);
  assert.equal(result.next.coins.length, 0);
  assert.equal(result.removedIds.coinIds.length, INITIAL_SEED_COINS.length);
  assert.equal(result.removedIds.batchIds.length, INITIAL_BATCHES.length);
  assert.equal(summarizeDemoData(result.next).hasAny, false);
});

test('stripDemoData preserves real user profiles, collections, boxes, and coins while stripping demo items', () => {
  const realProfile: VaultProfile = {
    id: 'profile_real_1',
    ownerId: 'local',
    name: 'Papa & Mimi Real Vault',
    relationshipNote: 'Actual safe deposit inventory',
    isDemo: false,
    createdAt: '2026-12-11T10:00:00.000Z',
    updatedAt: '2026-12-11T10:00:00.000Z',
  };
  const realCollection: VaultCollection = {
    id: 'coll_real_1',
    ownerId: 'local',
    profileId: 'profile_real_1',
    name: 'Bedroom Safe',
    description: 'Top shelf tins',
    isDemo: false,
    createdAt: '2026-12-11T10:01:00.000Z',
    updatedAt: '2026-12-11T10:01:00.000Z',
  };
  const realBatch: ArchiveBatch = {
    id: 'batch_real_1',
    ownerId: 'local',
    profileId: 'profile_real_1',
    collectionId: 'coll_real_1',
    name: 'Red Coffee Tin',
    locationNote: 'Silver halves',
    defaultSeries: 'walking_liberty_half',
    isDemo: false,
    createdAt: '2026-12-11T10:02:00.000Z',
    updatedAt: '2026-12-11T10:02:00.000Z',
  };
  const realCoin: CoinRecord = {
    ...INITIAL_SEED_COINS[0],
    id: 'coin_real_1',
    batchId: 'batch_real_1',
    isDemo: false,
  };
  // Also test a real coin logged inside a demo box — its box chain should be preserved & promoted!
  const realCoinInDemoBox: CoinRecord = {
    ...INITIAL_SEED_COINS[3],
    id: 'coin_real_in_demo_box',
    batchId: INITIAL_BATCHES[0].id,
    isDemo: false,
  };

  const result = stripDemoData({
    profiles: [...INITIAL_PROFILES, realProfile],
    collections: [...INITIAL_COLLECTIONS, realCollection],
    batches: [...INITIAL_BATCHES, realBatch],
    coins: [...INITIAL_SEED_COINS, realCoin, realCoinInDemoBox],
  });

  assert.equal(result.next.coins.length, 2);
  assert.ok(result.next.coins.some((c) => c.id === 'coin_real_1'));
  assert.ok(result.next.coins.some((c) => c.id === 'coin_real_in_demo_box'));
  assert.equal(result.next.batches.length, 2);
  assert.equal(result.next.batches.every((b) => b.isDemo === false), true);
  assert.equal(summarizeDemoData(result.next).hasAny, false);
});

test('cascade deletes remove nested collections, boxes, and coins cleanly', () => {
  const base = {
    profiles: INITIAL_PROFILES,
    collections: INITIAL_COLLECTIONS,
    batches: INITIAL_BATCHES,
    coins: INITIAL_SEED_COINS,
  };

  // Delete 1 batch
  const afterBatch = cascadeDeleteBatch(base, 'batch_quarter_roll_a');
  assert.equal(afterBatch.next.batches.length, 2);
  assert.equal(
    afterBatch.next.coins.some((c) => c.batchId === 'batch_quarter_roll_a'),
    false
  );
  assert.ok(afterBatch.removedCoinIds.length > 0);

  // Delete 1 collection (coll_demo_albums_rolls has 2 batches)
  const afterColl = cascadeDeleteCollection(base, 'coll_demo_albums_rolls');
  assert.equal(afterColl.next.collections.length, 1);
  assert.equal(afterColl.next.batches.length, 1);
  assert.equal(afterColl.removedBatchIds.length, 2);

  // Delete entire profile
  const afterProfile = cascadeDeleteProfile(base, 'profile_demo_papa_mimi');
  assert.equal(afterProfile.next.profiles.length, 0);
  assert.equal(afterProfile.next.collections.length, 0);
  assert.equal(afterProfile.next.batches.length, 0);
  assert.equal(afterProfile.next.coins.length, 0);
});

test('filterCoinsByHierarchy and getBatchHierarchyPath resolve Profile -> Collection -> Box accurately', () => {
  const path = getBatchHierarchyPath(
    'batch_whitman_dimes',
    INITIAL_PROFILES,
    INITIAL_COLLECTIONS,
    INITIAL_BATCHES
  );
  assert.equal(path.profile?.id, 'profile_demo_papa_mimi');
  assert.equal(path.collection?.id, 'coll_demo_albums_rolls');
  assert.equal(path.batch?.id, 'batch_whitman_dimes');
  assert.match(path.breadcrumb, /Papa & Mimi/);
  assert.match(path.breadcrumb, /Albums & Bank Rolls/);

  const safeCoins = filterCoinsByHierarchy(INITIAL_SEED_COINS, INITIAL_BATCHES, {
    collectionId: 'coll_demo_safe_silver',
  });
  assert.ok(safeCoins.length > 0);
  assert.equal(
    safeCoins.every((c) => c.batchId === 'batch_safe_tin_01'),
    true
  );
});

test('normalizeLegacyHierarchy upgrades flat boxes without re-seeding an empty vault', () => {
  const empty = normalizeLegacyHierarchy([], [], []);
  assert.equal(empty.profiles.length, 0);
  assert.equal(empty.collections.length, 0);
  assert.equal(empty.batches.length, 0);

  const legacy = normalizeLegacyHierarchy([], [], [
    {
      id: 'batch_custom_legacy',
      ownerId: 'local',
      name: 'Dad’s Desk Drawer',
      locationNote: 'Loose silver quarters',
      defaultSeries: 'washington_quarter',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ]);

  assert.equal(legacy.profiles.length, 1);
  assert.equal(legacy.collections.length, 1);
  assert.equal(legacy.batches[0].profileId, legacy.profiles[0].id);
  assert.equal(legacy.batches[0].collectionId, legacy.collections[0].id);
});
