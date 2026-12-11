# Security Specification — Assay Ledger Firestore Rules

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/users/{userId}` document and all nested `/batches/{batchId}` and `/coins/{coinId}` documents are strictly owned by `userId == request.auth.uid`. Cross-user reads, lists, updates, or deletes are universally denied.
2. **Verified Email Gate**: All authenticated write operations require `request.auth.token.email_verified == true`.
3. **Parent Existence (Master Gate)**: Creating a batch or coin requires the parent `/users/{userId}` document to exist. Creating a coin also requires its referenced `/users/{userId}/batches/{batchId}` document to exist.
4. **Immutable Provenance Fields**: `uid` (on users), `id`, `ownerId`, and `createdAt` (on batches and coins) cannot be modified after creation.
5. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
6. **Zero PII Exposure**: No email addresses, phone numbers, or street addresses are persisted in Firestore documents; user profile documents store only `uid` and `displayName`.
7. **Strict Schema & Volumetric Bounds**: All strings enforce exact `maxLength` matching `firebase-blueprint.json`, IDs enforce `^[a-zA-Z0-9_-]+$` and `<= 128` chars, enums are allowlisted, numbers have finite domain bounds (`year` 1900–2000, `quantity` 1–5000, non-negative valuations).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read**: Read `/users/u1/coins/c1` with `auth: null` -> `PERMISSION_DENIED`.
2. **Cross-Tenant List Scraping**: User `u2` calls `list` on `/users/u1/coins` -> `PERMISSION_DENIED`.
3. **Owner Identity Spoofing**: User `u1` creates coin under `/users/u1/coins/c1` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
4. **Unverified Email Write**: User `u1` with `email_verified: false` creates `/users/u1` -> `PERMISSION_DENIED`.
5. **Ghost / Shadow Field Injection**: Create coin with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Create coin with document ID containing spaces or 200 characters -> `PERMISSION_DENIED`.
7. **Orphaned Coin Record**: Create coin referencing non-existent `batchId: "ghost_box"` -> `PERMISSION_DENIED`.
8. **Backdated Timestamp Forgery**: Create coin with client-supplied past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering**: Update existing coin to mutate `createdAt` or `ownerId` -> `PERMISSION_DENIED`.
10. **Value Poisoning on Allowed Key**: Update coin `notes` with a 2,000-character string exceeding `maxLength: 500` -> `PERMISSION_DENIED`.
11. **Invalid Enum Injection**: Update coin `triageStatus` to `"free_gold"` -> `PERMISSION_DENIED`.
12. **Negative Valuation / Zero Quantity Manipulation**: Create coin with `quantity: 0` or `lowEstimate: -50` -> `PERMISSION_DENIED`.
