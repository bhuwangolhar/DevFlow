import { commentListSchema, commentSchema } from '@devflow/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { toast } from '@/components/ui/toast';
import { api } from '@/lib/api';

const path = (projectId: string, number: string) =>
  `/v1/projects/${projectId}/issues/${number}/comments`;
const key = (projectId: string, number: string) =>
  ['projects', projectId, 'issues', number, 'comments'] as const;

export const useComments = (projectId: string, number: string) =>
  useInfiniteQuery({
    queryKey: key(projectId, number),
    queryFn: ({ pageParam, signal }) => {
      const query = pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : '';
      return api.request(`${path(projectId, number)}${query}`, {
        schema: commentListSchema,
        signal,
      });
    },
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

export type CommentChange =
  | { method: 'POST'; body: string }
  | { method: 'PATCH'; id: string; body: string }
  | { method: 'DELETE'; id: string };

export function useCommentMutation(projectId: string, number: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: CommentChange) => {
      const url = `${path(projectId, number)}${'id' in change ? `/${change.id}` : ''}`;
      const schema: z.ZodType<unknown> = change.method === 'DELETE' ? z.undefined() : commentSchema;
      const body = 'body' in change ? { body: change.body } : undefined;
      return api.request(url, { method: change.method, body, schema });
    },
    onError: (error) => toast.add({ title: error.message, type: 'error' }),
    onSettled: () =>
      Promise.all(
        [key(projectId, number), ['projects', projectId, 'events']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
