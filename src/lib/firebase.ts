import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  ArchiveBatch,
  CoinRecord,
  VaultCollection,
  VaultProfile,
} from '../types/coin';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  await ensureUserProfile(result.user);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeId(raw: string, prefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned.length >= 1 && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return `${prefix}_${Date.now()}`;
}

function clampString(val: string, maxLen: number, fallback = ''): string {
  const trimmed = (val ?? fallback).trim();
  return trimmed.slice(0, maxLen);
}

function timestampToIso(ts: unknown): string {
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as Timestamp).toDate === 'function') {
    return (ts as Timestamp).toDate().toISOString();
  }
  if (typeof ts === 'string') return ts;
  return new Date().toISOString();
}

export async function ensureUserProfile(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: clampString(user.displayName || 'Family Archivist', 120, 'Family Archivist'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export function subscribeToUserArchive(
  userId: string,
  callbacks: {
    onProfiles: (profiles: VaultProfile[]) => void;
    onCollections: (collections: VaultCollection[]) => void;
    onBatches: (batches: ArchiveBatch[]) => void;
    onCoins: (coins: CoinRecord[]) => void;
  }
): Unsubscribe {
  const profilesPath = `users/${userId}/profiles`;
  const collectionsPath = `users/${userId}/collections`;
  const batchesPath = `users/${userId}/batches`;
  const coinsPath = `users/${userId}/coins`;

  const profilesQuery = query(
    collection(db, profilesPath),
    where('ownerId', '==', userId),
    limit(50)
  );
  const collectionsQuery = query(
    collection(db, collectionsPath),
    where('ownerId', '==', userId),
    limit(100)
  );
  const batchesQuery = query(
    collection(db, batchesPath),
    where('ownerId', '==', userId),
    limit(150)
  );
  const coinsQuery = query(
    collection(db, coinsPath),
    where('ownerId', '==', userId),
    limit(400)
  );

  const unsubProfiles = onSnapshot(
    profilesQuery,
    (snapshot) => {
      const items: VaultProfile[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          ownerId: String(data.ownerId ?? userId),
          name: String(data.name ?? 'Untitled Profile'),
          relationshipNote: String(data.relationshipNote ?? ''),
          isDemo: Boolean(data.isDemo),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      callbacks.onProfiles(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, profilesPath);
    }
  );

  const unsubCollections = onSnapshot(
    collectionsQuery,
    (snapshot) => {
      const items: VaultCollection[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          ownerId: String(data.ownerId ?? userId),
          profileId: String(data.profileId ?? ''),
          name: String(data.name ?? 'Untitled Collection'),
          description: String(data.description ?? ''),
          isDemo: Boolean(data.isDemo),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      callbacks.onCollections(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, collectionsPath);
    }
  );

  const unsubBatches = onSnapshot(
    batchesQuery,
    (snapshot) => {
      const items: ArchiveBatch[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          ownerId: String(data.ownerId ?? userId),
          profileId: String(data.profileId ?? ''),
          collectionId: String(data.collectionId ?? ''),
          name: String(data.name ?? 'Untitled Box'),
          locationNote: String(data.locationNote ?? ''),
          defaultSeries: data.defaultSeries as ArchiveBatch['defaultSeries'],
          isDemo: Boolean(data.isDemo),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      callbacks.onBatches(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, batchesPath);
    }
  );

  const unsubCoins = onSnapshot(
    coinsQuery,
    (snapshot) => {
      const items: CoinRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          ownerId: String(data.ownerId ?? userId),
          batchId: String(data.batchId ?? ''),
          series: data.series as CoinRecord['series'],
          year: Number(data.year ?? 1921),
          mintMark: data.mintMark as CoinRecord['mintMark'],
          varietyCode: String(data.varietyCode ?? ''),
          varietyName: String(data.varietyName ?? ''),
          isSleeper: Boolean(data.isSleeper),
          triageStatus: data.triageStatus as CoinRecord['triageStatus'],
          luster: data.luster as CoinRecord['luster'],
          contactMarks: data.contactMarks as CoinRecord['contactMarks'],
          strike: data.strike as CoinRecord['strike'],
          gradeBand: String(data.gradeBand ?? ''),
          lowEstimate: Number(data.lowEstimate ?? 0),
          highEstimate: Number(data.highEstimate ?? 0),
          meltFloor: Number(data.meltFloor ?? 0),
          quantity: Number(data.quantity ?? 1),
          notes: String(data.notes ?? ''),
          isDemo: Boolean(data.isDemo),
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      callbacks.onCoins(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, coinsPath);
    }
  );

  return () => {
    unsubProfiles();
    unsubCollections();
    unsubBatches();
    unsubCoins();
  };
}

export async function createCloudProfile(userId: string, profile: VaultProfile): Promise<void> {
  const safeId = sanitizeId(profile.id, 'profile');
  const path = `users/${userId}/profiles/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'profiles', safeId), {
      id: safeId,
      ownerId: userId,
      name: clampString(profile.name, 80, 'Family Vault'),
      relationshipNote: clampString(profile.relationshipNote, 200, ''),
      isDemo: Boolean(profile.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createCloudCollection(
  userId: string,
  coll: VaultCollection
): Promise<void> {
  const safeId = sanitizeId(coll.id, 'coll');
  const safeProfileId = sanitizeId(coll.profileId, 'profile');
  const path = `users/${userId}/collections/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'collections', safeId), {
      id: safeId,
      ownerId: userId,
      profileId: safeProfileId,
      name: clampString(coll.name, 80, 'Main Collection'),
      description: clampString(coll.description, 200, ''),
      isDemo: Boolean(coll.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createCloudBatch(userId: string, batch: ArchiveBatch): Promise<void> {
  const safeId = sanitizeId(batch.id, 'batch');
  const safeProfileId = sanitizeId(batch.profileId, 'profile');
  const safeCollectionId = sanitizeId(batch.collectionId, 'coll');
  const path = `users/${userId}/batches/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'batches', safeId), {
      id: safeId,
      ownerId: userId,
      profileId: safeProfileId,
      collectionId: safeCollectionId,
      name: clampString(batch.name, 80, 'Archive Box'),
      locationNote: clampString(batch.locationNote, 200, ''),
      defaultSeries: clampString(batch.defaultSeries, 40, 'morgan_dollar'),
      isDemo: Boolean(batch.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createCloudCoin(userId: string, coin: CoinRecord): Promise<void> {
  const safeId = sanitizeId(coin.id, 'coin');
  const safeBatchId = sanitizeId(coin.batchId, 'batch');
  const path = `users/${userId}/coins/${safeId}`;
  const low = Math.max(0, Math.min(5000000, Number(coin.lowEstimate) || 0));
  const high = Math.max(low, Math.min(5000000, Number(coin.highEstimate) || low));

  try {
    await setDoc(doc(db, 'users', userId, 'coins', safeId), {
      id: safeId,
      ownerId: userId,
      batchId: safeBatchId,
      series: clampString(coin.series, 40, 'morgan_dollar'),
      year: Math.max(1878, Math.min(2005, Math.round(coin.year))),
      mintMark: clampString(coin.mintMark, 12, 'P'),
      varietyCode: clampString(coin.varietyCode, 40, ''),
      varietyName: clampString(coin.varietyName, 120, ''),
      isSleeper: Boolean(coin.isSleeper),
      triageStatus: coin.triageStatus,
      luster: coin.luster,
      contactMarks: coin.contactMarks,
      strike: coin.strike,
      gradeBand: clampString(coin.gradeBand, 40, 'MS-63 to MS-64 (Choice Unc)'),
      lowEstimate: low,
      highEstimate: high,
      meltFloor: Math.max(0, Math.min(500000, Number(coin.meltFloor) || 0)),
      quantity: Math.max(1, Math.min(5000, Math.round(coin.quantity || 1))),
      notes: clampString(coin.notes, 500, ''),
      isDemo: Boolean(coin.isDemo),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudCoinDetails(userId: string, coin: CoinRecord): Promise<void> {
  const safeId = sanitizeId(coin.id, 'coin');
  const path = `users/${userId}/coins/${safeId}`;
  const low = Math.max(0, Math.min(5000000, Number(coin.lowEstimate) || 0));
  const high = Math.max(low, Math.min(5000000, Number(coin.highEstimate) || low));
  try {
    await updateDoc(doc(db, 'users', userId, 'coins', safeId), {
      luster: coin.luster,
      contactMarks: coin.contactMarks,
      strike: coin.strike,
      gradeBand: clampString(coin.gradeBand, 40, 'MS-63 to MS-64 (Choice Unc)'),
      lowEstimate: low,
      highEstimate: high,
      meltFloor: Math.max(0, Math.min(500000, Number(coin.meltFloor) || 0)),
      triageStatus: coin.triageStatus,
      notes: clampString(coin.notes, 500, ''),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudCoin(userId: string, coinId: string): Promise<void> {
  const safeId = sanitizeId(coinId, 'coin');
  const path = `users/${userId}/coins/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'coins', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteCloudHierarchyDocs(
  userId: string,
  ids: {
    profileIds?: string[];
    collectionIds?: string[];
    batchIds?: string[];
    coinIds?: string[];
  }
): Promise<void> {
  const ops: Array<{ col: 'profiles' | 'collections' | 'batches' | 'coins'; id: string }> = [
    ...(ids.coinIds ?? []).map((id) => ({ col: 'coins' as const, id })),
    ...(ids.batchIds ?? []).map((id) => ({ col: 'batches' as const, id })),
    ...(ids.collectionIds ?? []).map((id) => ({ col: 'collections' as const, id })),
    ...(ids.profileIds ?? []).map((id) => ({ col: 'profiles' as const, id })),
  ];
  if (ops.length === 0) return;

  const path = `users/${userId}`;
  try {
    for (let i = 0; i < ops.length; i += 400) {
      const wb = writeBatch(db);
      for (const item of ops.slice(i, i + 400)) {
        wb.delete(doc(db, 'users', userId, item.col, sanitizeId(item.id, item.col)));
      }
      await wb.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Explicit user-triggered import of local profiles, collections, batches & coins into Firestore.
 */
export async function importArchiveToCloud(
  user: User,
  profiles: VaultProfile[],
  collections: VaultCollection[],
  batches: ArchiveBatch[],
  coins: CoinRecord[]
): Promise<void> {
  const userId = user.uid;
  await ensureUserProfile(user);

  const path = `users/${userId}/coins`;
  try {
    const [existingProfilesSnap, existingCollectionsSnap, existingBatchesSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', userId, 'profiles'), where('ownerId', '==', userId), limit(50))),
      getDocs(query(collection(db, 'users', userId, 'collections'), where('ownerId', '==', userId), limit(100))),
      getDocs(query(collection(db, 'users', userId, 'batches'), where('ownerId', '==', userId), limit(150))),
    ]);

    const existingProfileIds = new Set(existingProfilesSnap.docs.map((d) => d.id));
    const existingCollectionIds = new Set(existingCollectionsSnap.docs.map((d) => d.id));
    const existingBatchIds = new Set(existingBatchesSnap.docs.map((d) => d.id));

    const wb = writeBatch(db);

    for (const p of profiles.slice(0, 15)) {
      const safeId = sanitizeId(p.id, 'profile');
      if (!existingProfileIds.has(safeId)) {
        wb.set(doc(db, 'users', userId, 'profiles', safeId), {
          id: safeId,
          ownerId: userId,
          name: clampString(p.name, 80, 'Family Vault'),
          relationshipNote: clampString(p.relationshipNote, 200, ''),
          isDemo: Boolean(p.isDemo),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const c of collections.slice(0, 20)) {
      const safeId = sanitizeId(c.id, 'coll');
      if (!existingCollectionIds.has(safeId)) {
        wb.set(doc(db, 'users', userId, 'collections', safeId), {
          id: safeId,
          ownerId: userId,
          profileId: sanitizeId(c.profileId, 'profile'),
          name: clampString(c.name, 80, 'Main Collection'),
          description: clampString(c.description, 200, ''),
          isDemo: Boolean(c.isDemo),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const b of batches.slice(0, 25)) {
      const safeBatchId = sanitizeId(b.id, 'batch');
      if (!existingBatchIds.has(safeBatchId)) {
        wb.set(doc(db, 'users', userId, 'batches', safeBatchId), {
          id: safeBatchId,
          ownerId: userId,
          profileId: sanitizeId(b.profileId, 'profile'),
          collectionId: sanitizeId(b.collectionId, 'coll'),
          name: clampString(b.name, 80, 'Archive Box'),
          locationNote: clampString(b.locationNote, 200, ''),
          defaultSeries: clampString(b.defaultSeries, 40, 'morgan_dollar'),
          isDemo: Boolean(b.isDemo),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const c of coins.slice(0, 40)) {
      const safeCoinId = sanitizeId(c.id, 'coin');
      const safeBatchId = sanitizeId(c.batchId, 'batch');
      const low = Math.max(0, Math.min(5000000, Number(c.lowEstimate) || 0));
      const high = Math.max(low, Math.min(5000000, Number(c.highEstimate) || low));
      wb.set(doc(db, 'users', userId, 'coins', safeCoinId), {
        id: safeCoinId,
        ownerId: userId,
        batchId: safeBatchId,
        series: clampString(c.series, 40, 'morgan_dollar'),
        year: Math.max(1878, Math.min(2005, Math.round(c.year))),
        mintMark: clampString(c.mintMark, 12, 'P'),
        varietyCode: clampString(c.varietyCode, 40, ''),
        varietyName: clampString(c.varietyName, 120, ''),
        isSleeper: Boolean(c.isSleeper),
        triageStatus: c.triageStatus,
        luster: c.luster,
        contactMarks: c.contactMarks,
        strike: c.strike,
        gradeBand: clampString(c.gradeBand, 40, 'MS-63 to MS-64 (Choice Unc)'),
        lowEstimate: low,
        highEstimate: high,
        meltFloor: Math.max(0, Math.min(500000, Number(c.meltFloor) || 0)),
        quantity: Math.max(1, Math.min(5000, Math.round(c.quantity || 1))),
        notes: clampString(c.notes, 500, ''),
        isDemo: Boolean(c.isDemo),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await wb.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
