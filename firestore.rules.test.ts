import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Static and structural verification suite for Mimi's Keepsake Co. Firestore rules
 * against the Dirty Dozen security invariants in security_spec.md.
 */
const rulesPath = path.resolve(process.cwd(), 'firestore.rules');

test('firestore.rules exists and enforces rules_version 2 with default deny catch-all', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules protects all 5 collections from blueprint without blanket reads', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /match \/users\/\{userId\}/);
  assert.match(rules, /match \/profiles\/\{profileId\}/);
  assert.match(rules, /match \/collections\/\{collectionId\}/);
  assert.match(rules, /match \/batches\/\{batchId\}/);
  assert.match(rules, /match \/coins\/\{coinId\}/);
  // No blanket reads
  assert.doesNotMatch(rules, /allow read:\s*if\s*isSignedIn\(\);/);
  assert.doesNotMatch(rules, /allow list:\s*if\s*isSignedIn\(\);/);
});

test('firestore.rules enforces Dirty Dozen gates across full hierarchy', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /function isValidVaultProfile\(data, userId, profileId\)/);
  assert.match(rules, /function isValidVaultCollection\(data, userId, collectionId\)/);
  assert.match(rules, /function isValidArchiveBatch\(data, userId, batchId\)/);
  assert.match(rules, /function isValidCoinRecord\(data, userId, coinId\)/);
  assert.match(rules, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /incoming\(\)\.createdAt\s*==\s*request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
  assert.match(rules, /resource\.data\.ownerId\s*==\s*request\.auth\.uid/);
  assert.match(rules, /vaultProfileExists\(userId, incoming\(\)\.profileId\)/);
  assert.match(rules, /vaultCollectionExists\(userId, incoming\(\)\.collectionId\)/);
  assert.match(rules, /batchExists\(userId, incoming\(\)\.batchId\)/);
});
