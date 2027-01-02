import type { Board, MoveIssue } from '@devflow/shared';

export interface PlannedMove {
  number: number;
  body: MoveIssue;
  board: Board;
}

/**
 * Where a drop puts the card: the board as it should look at once, and the neighbours to send.
 * `overId` is the card or column under the pointer. Returns null when nothing would change.
 */
export function planMove(board: Board, cardId: string, overId: string): PlannedMove | null {
  const from = board.columns.find((column) => column.issues.some((card) => card.id === cardId));
  const to = board.columns.find(
    (column) => column.state.id === overId || column.issues.some((card) => card.id === overId),
  );
  const card = from?.issues.find((item) => item.id === cardId);
  if (!from || !to || !card) return null;

  const others = to.issues.filter((item) => item.id !== cardId);
  const overIndex = to.issues.findIndex((item) => item.id === overId);
  const index = overIndex === -1 ? others.length : overIndex;
  if (from === to && to.issues.indexOf(card) === Math.min(index, others.length)) return null;

  const moved = { ...card, state: to.state };
  const next = [...others.slice(0, index), moved, ...others.slice(index)];
  return {
    number: card.number,
    body: {
      stateId: to.state.id,
      afterId: next[index - 1]?.id ?? null,
      beforeId: next[index + 1]?.id ?? null,
    },
    board: {
      columns: board.columns.map((column) => {
        if (column === to) return { ...column, issues: next };
        if (column === from) {
          return { ...column, issues: column.issues.filter((item) => item.id !== cardId) };
        }
        return column;
      }),
    },
  };
}
