import type { Board } from '@devflow/shared';
import { describe, expect, it } from 'vitest';
import { planMove } from './move';
import { boardFixture } from './test-board';

const board = boardFixture();
const titles = (result: Board | undefined, column: number) =>
  result?.columns[column]?.issues.map((card) => card.id);

describe('planMove', () => {
  it('reorders down and up inside a column', () => {
    const down = planMove(board, 'a', 'b');
    expect(titles(down?.board, 0)).toEqual(['b', 'a', 'c']);
    expect(down?.body).toEqual({ stateId: 'todo', afterId: 'b', beforeId: 'c' });

    const up = planMove(board, 'c', 'a');
    expect(titles(up?.board, 0)).toEqual(['c', 'a', 'b']);
    expect(up?.body).toEqual({ stateId: 'todo', afterId: null, beforeId: 'a' });
  });

  it('drops onto an empty column and above a card in another one', () => {
    const empty = planMove(board, 'b', 'done');
    expect(empty?.body).toEqual({ stateId: 'done', afterId: null, beforeId: null });
    expect(titles(empty?.board, 0)).toEqual(['a', 'c']);

    const above = planMove(board, 'a', 'd');
    expect(titles(above?.board, 1)).toEqual(['a', 'd']);
    expect(above?.board.columns[1]?.issues[0]?.state.id).toBe('doing');
  });

  it('does nothing when the card stays where it was', () => {
    expect(planMove(board, 'b', 'b')).toBeNull();
    expect(planMove(board, 'c', 'todo')).toBeNull();
  });
});
