import type { CreateIssue, UpdateIssue } from '@devflow/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast';
import {
  checkDraft,
  createIssue,
  fetchDuplicates,
  fetchIssue,
  fetchIssues,
  updateIssue,
  type IssueFilters,
} from './api';

const key = (projectId: string) => ['projects', projectId, 'issues'] as const;

export const useIssues = (projectId: string, filters: IssueFilters) =>
  useInfiniteQuery({
    queryKey: [...key(projectId), 'list', filters],
    queryFn: ({ pageParam, signal }) => fetchIssues(projectId, filters, pageParam, signal),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

export const useIssue = (projectId: string, number: string) =>
  useQuery({
    queryKey: [...key(projectId), number],
    queryFn: ({ signal }) => fetchIssue(projectId, number, signal),
  });

export function useCreateIssue(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateIssue) => createIssue(projectId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects', projectId] }),
  });
}

export function useUpdateIssue(projectId: string, number: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateIssue) => updateIssue(projectId, number, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects', projectId] }),
    onError: (error) => toast.add({ title: error.message, type: 'error' }),
  });
}

export const useDuplicates = (projectId: string, number: string) =>
  useQuery({
    queryKey: [...key(projectId), number, 'duplicates'],
    queryFn: ({ signal }) => fetchDuplicates(projectId, number, signal),
    // The worker indexes a new issue shortly after it is saved. Stop asking if it cannot.
    refetchInterval: (query) =>
      query.state.data?.status === 'pending' && query.state.dataUpdateCount < 10 ? 2_000 : false,
  });

/** A short title says too little to compare. */
export const MIN_DRAFT_TITLE = 8;

export const useDraftDuplicates = (projectId: string, title: string, body: string) =>
  useQuery({
    queryKey: ['duplicate-draft', projectId, title, body],
    queryFn: ({ signal }) => checkDraft(projectId, { title, body }, signal),
    enabled: title.length >= MIN_DRAFT_TITLE,
    // Each request costs a model call, so the same text is never asked about twice.
    staleTime: Infinity,
    retry: false,
  });
