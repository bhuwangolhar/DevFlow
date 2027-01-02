import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/components/ui/toast';
import { fetchAdminStatus, fetchJobs, retryJob } from './api';

export const useAdminStatus = () =>
  useQuery({
    queryKey: ['admin', 'status'],
    queryFn: ({ signal }) => fetchAdminStatus(signal),
    staleTime: Infinity,
  });

export const useJobs = (status: string) =>
  useInfiniteQuery({
    queryKey: ['admin', 'jobs', status],
    queryFn: ({ pageParam, signal }) => fetchJobs(status, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });

export function useRetryJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: retryJob,
    onSuccess: () => toast.add({ title: 'Job queued again', type: 'success' }),
    onError: (error) => toast.add({ title: error.message, type: 'error' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['admin', 'jobs'] }),
  });
}
