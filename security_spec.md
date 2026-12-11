# Security Specification — Mimi’s Keepsake Co. Firestore Rules

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/users/{userId}` document and all nested `/profiles/{profileId}`, `/collections/{collectionId}`, `/batches/{batchId}`, and `/coins/{coinId}` documents are strictly owned by `userId == request.auth.uid`. Cross-user reads, lists, updates, or deletes are universally denied.
2. **Verified Email Gate**: All authenticated write operations require `request.auth.token.email_verified == true`.
3. **Hierarchical Parent Existence (Master Gate)**:
   - Creating a `VaultProfile` requires `/users/{userId}` to exist.
   - Creating a `VaultCollection` requires `/users/{userId}` and its referenced `/users/{userId}/profiles/{profileId}` to exist (or be created atomically via `existsAfter`).
   - Creating an `ArchiveBatch` (Box/Roll) requires `/users/{userId}`, `/profiles/{profileId}`, and `/collections/{collectionId}` to exist.
   - Creating a `CoinRecord` requires `/users/{userId}` and `/batches/{batchId}` to exist.
4. **Immutable Provenance Fields**: `uid` (on users), `id`, `ownerId`, and `createdAt` (on profiles, collections, batches, and coins) cannot be modified after creation.
5. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
6. **Zero PII Exposure**: No email addresses, phone numbers, or street addresses are persisted in Firestore documents; user root documents store only `uid` and `displayName`.
7. **Strict Schema & Volumetric Bounds**: All strings enforce exact `maxLength` matching `firebase-blueprint.json`, IDs enforce `^[a-zA-Z0-9_-]+$` and `<= 128` chars, enums are allowlisted, `isDemo` is strictly boolean, and numeric fields have finite domain bounds (`year` 1878–2005, `quantity` 1–5000, non-negative valuations).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read**: Read `/users/u1/coins/c1` or `/users/u1/profiles/p1` with `auth: null` -> `PERMISSION_DENIED`.
2. **Cross-Tenant List Scraping**: User `u2` calls `list` on `/users/u1/collections` or `/users/u1/coins` -> `PERMISSION_DENIED`.
3. **Owner Identity Spoofing**: User `u1` creates profile/collection/coin under `/users/u1/...` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
4. **Unverified Email Write**: User `u1` with `email_verified: false` creates `/users/u1/profiles/p1` -> `PERMISSION_DENIED`.
5. **Ghost / Shadow Field Injection**: Create profile, collection, batch, or coin with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Create collection or coin with document ID containing spaces or 200 characters -> `PERMISSION_DENIED`.
7. **Orphaned Hierarchy Record**: Create collection referencing non-existent `profileId: "ghost_profile"`, or batch referencing non-existent `collectionId: "ghost_coll"`, or coin referencing non-existent `batchId: "ghost_box"` -> `PERMISSION_DENIED`.
8. **Backdated Timestamp Forgery**: Create record with client-supplied past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Update existing profile/collection/batch/coin to mutate `createdAt` or `ownerId` -> `PERMISSION_DENIED`.
10. **Value Poisoning on Allowed Key**: Update collection `description` with a 500-char string (exceeding `maxLength: 200`) or coin `notes` exceeding `maxLength: 500` -> `PERMISSION_DENIED`.
11. **Invalid Enum / Type Injection**: Update coin `triageStatus` to `"free_gold"` or set `isDemo` to `"yes"` -> `PERMISSION_DENIED`.
12. **Negative Valuation / Zero Quantity Manipulation**: Create coin with `quantity: 0` or `lowEstimate: -50` -> `PERMISSION_DENIED`.
