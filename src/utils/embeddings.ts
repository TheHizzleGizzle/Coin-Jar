export type SmartMatchKind = 'trove_coin' | 'sleeper_variety' | 'coin_series';

export interface SmartMatchCandidate {
  id: string;
  kind: SmartMatchKind;
  title: string;
  subtitle: string;
  description: string;
  searchText: string;
  seriesId?: string;
  year?: number;
  mintMark?: string;
  varietyCode?: string;
  coinId?: string;
  priceRangeLabel?: string;
  clockPosition?: string;
  triageStatus?: string;
  imageAssetPath?: string;
}

export interface SmartMatchResult extends SmartMatchCandidate {
  score: number; // Raw cosine similarity [-1, 1]
  matchPercent: number; // Normalized 0–100 display score
}

/**
 * Computes exact cosine similarity between two equal-length embedding vectors.
 * Returns 0 if either vector is empty, mismatched in length, or zero-magnitude.
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i += 1) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (!Number.isFinite(denom) || denom === 0) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}

/**
 * Maps raw cosine similarity to a clean 0–100 integer percentage for display.
 * Gemini multimodal embeddings typically cluster positive matches in [0.35, 0.92],
 * while clamping raw negative values to 0.
 */
export function similarityToPercent(score: number): number {
  if (!Number.isFinite(score) || score <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(score * 100)));
}

/**
 * Ranks candidate items against a query embedding vector by descending cosine similarity.
 */
export function rankCandidatesBySimilarity<T extends SmartMatchCandidate>(
  queryVector: readonly number[],
  items: ReadonlyArray<{ candidate: T; vector: readonly number[] }>,
  limit = 12
): Array<T & { score: number; matchPercent: number }> {
  const scored = items.map(({ candidate, vector }) => {
    const score = cosineSimilarity(queryVector, vector);
    return {
      ...candidate,
      score: Number(score.toFixed(4)),
      matchPercent: similarityToPercent(score),
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, Math.max(1, limit));
}
