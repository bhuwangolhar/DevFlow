import type { Board } from '@devflow/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/app/query-client';
import { useMoveCard } from './hooks';
import { planMove } from './move';
import { boardFixture } from './test-board';

describe('useMoveCard', () => {
  it('moves at once, then rolls back when the server refuses', async () => {
    let answer: (response: Response) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    const client = createQueryClient();
    const key = ['projects', 'p', 'board'];
    const before = boardFixture();
    client.setQueryData(key, before);
    const { result } = renderHook(() => useMoveCard('p'), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    const planned = planMove(before, 'a', 'done');
    if (!planned) throw new Error('expected a move');

    act(() => result.current.mutate(planned));
    await waitFor(() =>
      expect(client.getQueryData<Board>(key)?.columns[2]?.issues).toHaveLength(1),
    );

    act(() =>
      answer(
        new Response(JSON.stringify({ error: { code: 'CONFLICT', message: 'Changed' } }), {
          status: 409,
        }),
      ),
    );
    await waitFor(() => expect(client.getQueryData<Board>(key)).toEqual(before));
  });
});
