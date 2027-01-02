import type { Board } from '@devflow/shared';

const NOW = '2026-12-26T10:00:00.000Z';

/** Test data: short ids keep the expectations readable. */
export function boardFixture(): Board {
  const column = (id: string, category: 'todo' | 'in_progress' | 'done', cards: string[]) => {
    const state = { id, name: id, category, position: 0 };
    return {
      state,
      hasMore: false,
      issues: cards.map((card) => ({
        id: card,
        number: card.charCodeAt(0) - 96,
        title: `Card ${card}`,
        priority: 'medium' as const,
        state,
        labels: [],
        assignee: null,
        reporter: { id: 'u', login: 'u', displayName: 'U', avatarUrl: null },
        boardRank: card,
        closedAt: null,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    };
  };
  return {
    columns: [
      column('todo', 'todo', ['a', 'b', 'c']),
      column('doing', 'in_progress', ['d']),
      column('done', 'done', []),
    ],
  };
}
