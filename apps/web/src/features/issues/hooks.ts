import type { CreateIssue, UpdateIssue } from '@devflow/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast';
import { createIssue, fetchIssue, fetchIssues, updateIssue, type IssueFilters } from './api';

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
