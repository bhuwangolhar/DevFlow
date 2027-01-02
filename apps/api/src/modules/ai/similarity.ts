/**
 * Similarity scales differ between models, so each has its own threshold. The mock value
 * comes from `npm run ai:eval` (docs/ai-eval.md). The Gemini value is NOT measured yet:
 * run the eval with a key and set DUPLICATE_THRESHOLD to what it reports.
 */
const THRESHOLDS: Record<string, number> = {
  'mock-bow-768': 0.25,
  'gemini-embedding-2': 0.85,
};

export const duplicateThreshold = (model: string, override?: number): number =>
  override ?? THRESHOLDS[model] ?? 0.85;

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let lengthA = 0;
  let lengthB = 0;
  for (const [i, x] of a.entries()) {
    const y = b[i] ?? 0;
    dot += x * y;
    lengthA += x * x;
    lengthB += y * y;
  }
  return lengthA && lengthB ? dot / Math.sqrt(lengthA * lengthB) : 0;
}

export interface ScoredPair {
  similarity: number;
  isDuplicate: boolean;
}

/** Precision: how many flagged pairs are right. Recall: how many duplicates are found. */
export function precisionRecall(pairs: readonly ScoredPair[], threshold: number) {
  const flagged = pairs.filter((pair) => pair.similarity >= threshold);
  const truePositives = flagged.filter((pair) => pair.isDuplicate).length;
  const duplicates = pairs.filter((pair) => pair.isDuplicate).length;
  const precision = flagged.length ? truePositives / flagged.length : 0;
  const recall = duplicates ? truePositives / duplicates : 0;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { threshold, precision, recall, f1 };
}
