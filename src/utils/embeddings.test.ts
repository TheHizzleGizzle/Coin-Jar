import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cosineSimilarity,
  rankCandidatesBySimilarity,
  similarityToPercent,
  type SmartMatchCandidate,
} from './embeddings.ts';

test('cosineSimilarity returns 1 for identical vectors, 0 for orthogonal, and -1 for opposite', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 2, 3], [2, 4, 6]) - 1) < 1e-9);
  assert.ok(Math.abs(cosineSimilarity([1, 0, 0], [0, 1, 0])) < 1e-9);
  assert.ok(Math.abs(cosineSimilarity([1, -1], [-1, 1]) + 1) < 1e-9);
});

test('cosineSimilarity handles zero vectors and mismatched lengths gracefully', () => {
  assert.equal(cosineSimilarity([], []), 0);
  assert.equal(cosineSimilarity([0, 0, 0], [1, 2, 3]), 0);
  assert.equal(cosineSimilarity([1, 2], [1, 2, 3]), 0);
});

test('similarityToPercent clamps negative scores to 0 and converts valid similarity to 0–100', () => {
  assert.equal(similarityToPercent(-0.4), 0);
  assert.equal(similarityToPercent(0), 0);
  assert.equal(similarityToPercent(0.846), 85);
  assert.equal(similarityToPercent(1.2), 100);
});

test('rankCandidatesBySimilarity orders items strictly by descending cosine similarity and respects limit', () => {
  const base: Omit<SmartMatchCandidate, 'id' | 'title'> = {
    kind: 'sleeper_variety',
    subtitle: 'Mercury Dime',
    description: 'Check reverse 5 o clock',
    searchText: '1916-D Mercury Dime',
  };

  const ranked = rankCandidatesBySimilarity(
    [1, 0, 0],
    [
      { candidate: { ...base, id: 'low', title: 'Low Match' }, vector: [0.1, 0.99, 0] },
      { candidate: { ...base, id: 'best', title: 'Best Match' }, vector: [0.98, 0.2, 0] },
      { candidate: { ...base, id: 'mid', title: 'Mid Match' }, vector: [0.7, 0.7, 0] },
    ],
    2
  );

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].id, 'best');
  assert.equal(ranked[1].id, 'mid');
  assert.ok(ranked[0].score > ranked[1].score);
  assert.ok(ranked[0].matchPercent >= ranked[1].matchPercent);
});
