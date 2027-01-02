import type { CreatePull, CreatePullComment, CreateReview, CreateRevision } from '@devflow/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast';
import {
  addComment,
  addRevision,
  closePull,
  mergePull,
  createPull,
  fetchChecks,
  fetchComments,
  fetchFiles,
  fetchMergeability,
  fetchPull,
  fetchPulls,
  fetchReviews,
  fetchSummary,
  markReady,
  regenerateSummary,
  setResolved,
  submitReview,
} from './api';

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
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', projectId] }),
    onError: (error) => toast.add({ title: error.message, type: 'error' }),
  });
}

export const useCreatePull = (projectId: string) =>
  usePullMutation(projectId, (body: CreatePull) => createPull(projectId, body));

export const useAddRevision = (projectId: string, number: string) =>
  usePullMutation(projectId, (body: CreateRevision) => addRevision(projectId, number, body));

export const useMarkReady = (projectId: string, number: string) =>
  usePullMutation(projectId, () => markReady(projectId, number));

export const useReviews = (projectId: string, number: string) =>
  useQuery({
    queryKey: [...key(projectId), number, 'reviews'],
    queryFn: ({ signal }) => fetchReviews(projectId, number, signal),
  });

export const useSubmitReview = (projectId: string, number: string) =>
  usePullMutation(projectId, (body: CreateReview) => submitReview(projectId, number, body));

export const usePullComments = (projectId: string, number: string) =>
  useQuery({
    queryKey: [...key(projectId), number, 'comments'],
    queryFn: ({ signal }) => fetchComments(projectId, number, signal),
  });

export const useAddComment = (projectId: string, number: string) =>
  usePullMutation(projectId, (body: CreatePullComment) => addComment(projectId, number, body));

export const useResolveThread = (projectId: string, number: string) =>
  usePullMutation(projectId, ({ id, resolved }: { id: string; resolved: boolean }) =>
    setResolved(projectId, number, id, resolved),
  );

export const useMergePull = (projectId: string, number: string) =>
  usePullMutation(projectId, (headSha: string) => mergePull(projectId, number, headSha));

export const useClosePull = (projectId: string, number: string) =>
  usePullMutation(projectId, () => closePull(projectId, number));

export const useChecks = (projectId: string, number: string) =>
  useQuery({
    queryKey: [...key(projectId), number, 'checks'],
    queryFn: ({ signal }) => fetchChecks(projectId, number, signal),
  });

export const useMergeability = (projectId: string, number: string, enabled: boolean) =>
  useQuery({
    queryKey: [...key(projectId), number, 'mergeability'],
    queryFn: ({ signal }) => fetchMergeability(projectId, number, signal),
    enabled,
  });

export const useSummary = (projectId: string, number: string) =>
  useQuery({
    queryKey: [...key(projectId), number, 'ai-summary'],
    queryFn: ({ signal }) => fetchSummary(projectId, number, signal),
    // The worker writes it in the background.
    refetchInterval: (query) => (query.state.data?.status === 'pending' ? 2_000 : false),
  });

export const useRegenerateSummary = (projectId: string, number: string) =>
  usePullMutation(projectId, () => regenerateSummary(projectId, number));
