import { boardSchema, issueSchema, type Board } from '@devflow/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api';
import type { PlannedMove } from './move';

const boardKey = (projectId: string) => ['projects', projectId, 'board'] as const;

export const useBoard = (projectId: string) =>
  useQuery({
    queryKey: boardKey(projectId),
    queryFn: ({ signal }) =>
      api.request(`/v1/projects/${projectId}/board`, { schema: boardSchema, signal }),
  });

/** Optimistic: the card moves at once and jumps back if the server refuses. */
export function useMoveCard(projectId: string) {
  const queryClient = useQueryClient();
  const key = boardKey(projectId);
  return useMutation({
    // One move at a time, in order: each one is planned against the previous result.
    scope: { id: `board-${projectId}` },
    mutationFn: ({ number, body }: PlannedMove) =>
      api.request(`/v1/projects/${projectId}/issues/${String(number)}/move`, {
        method: 'POST',
        body,
        schema: issueSchema,
      }),
    onMutate: async ({ board }) => {
      // A refetch already in flight would overwrite the optimistic board with old data.
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Board>(key);
      queryClient.setQueryData(key, board);
      return { previous };
    },
    onError: (error, _move, context) => {
      queryClient.setQueryData(key, context?.previous);
      toast.add({ title: error.message, type: 'error' });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', projectId] }),
  });
}
