import type { CreatePull, CreateRevision } from '@devflow/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast';
import { addRevision, createPull, fetchFiles, fetchPull, fetchPulls, markReady } from './api';

const key = (projectId: string) => ['projects', projectId, 'pulls'] as const;

export const usePulls = (projectId: string, status: string) =>
  useInfiniteQuery({
    queryKey: [...key(projectId), 'list', status],
    queryFn: ({ pageParam, signal }) => fetchPulls(projectId, status, pageParam, signal),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

export const usePull = (projectId: string, number: string, enabled = true) =>
  useQuery({
    queryKey: [...key(projectId), number],
    queryFn: ({ signal }) => fetchPull(projectId, number, signal),
    enabled,
  });

export const usePullFiles = (projectId: string, number: string) =>
  useQuery({
    queryKey: [...key(projectId), number, 'files'],
    queryFn: ({ signal }) => fetchFiles(projectId, number, signal),
  });

function usePullMutation<TInput, TResult>(
  projectId: string,
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects', projectId] }),
    onError: (error) => toast.add({ title: error.message, type: 'error' }),
  });
}

export const useCreatePull = (projectId: string) =>
  usePullMutation(projectId, (body: CreatePull) => createPull(projectId, body));

export const useAddRevision = (projectId: string, number: string) =>
  usePullMutation(projectId, (body: CreateRevision) => addRevision(projectId, number, body));

export const useMarkReady = (projectId: string, number: string) =>
  usePullMutation(projectId, () => markReady(projectId, number));
