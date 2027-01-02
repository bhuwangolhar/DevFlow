import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';
import { ConflictError } from '../../common/errors/app-error';

/** Keys grow when cards are repeatedly dropped into the same gap. */
export const MAX_RANK_LENGTH = 32;

const stale = () => new ConflictError('The board has changed. Reload and try again');

/** Where to insert, given the column (without the moved card) in board order. */
export function insertionIndex(
  ids: string[],
  { afterId, beforeId }: { afterId: string | null; beforeId: string | null },
): number {
  const after = afterId === null ? undefined : ids.indexOf(afterId);
  const before = beforeId === null ? undefined : ids.indexOf(beforeId);
  if (after === -1 || before === -1) throw stale();
  if (after !== undefined) {
    if (before !== undefined && before <= after) throw stale();
    // The real next card bounds the new key, even if another card has slipped in since.
    return after + 1;
  }
  return before ?? ids.length;
}

/**
 * The new card's key. When it would be too long, every card in the column gets a fresh short key:
 * `others` then lists them in order.
 */
export function planPlacement(ranks: string[], index: number) {
  const rank = generateKeyBetween(ranks[index - 1] ?? null, ranks[index] ?? null);
  if (rank.length <= MAX_RANK_LENGTH) return { rank, others: null };

  const fresh = generateNKeysBetween(null, null, ranks.length + 1);
  const [own] = fresh.splice(index, 1);
  if (own === undefined) throw new Error('Rebalancing produced no key');
  return { rank: own, others: fresh };
}
