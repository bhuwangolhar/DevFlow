import { eventListSchema } from '@devflow/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const useActivity = (projectId: string) =>
  useInfiniteQuery({
    queryKey: ['projects', projectId, 'events'],
    queryFn: ({ pageParam, signal }) => {
      const query = pageParam ? `?cursor=${String(pageParam)}` : '';
      return api.request(`/v1/projects/${projectId}/events${query}`, {
        schema: eventListSchema,
        signal,
      });
    },
    initialPageParam: 0,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
