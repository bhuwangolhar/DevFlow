import { adminJobListSchema, adminJobSchema, adminStatusSchema } from '@devflow/shared';
import { api } from '@/lib/api';

export const fetchAdminStatus = (signal: AbortSignal) =>
  api.request('/v1/admin/status', { schema: adminStatusSchema, signal });

export function fetchJobs(status: string, cursor: string | null, signal: AbortSignal) {
  const query = new URLSearchParams();
  if (status) query.set('status', status);
  if (cursor) query.set('cursor', cursor);
  const suffix = query.size > 0 ? `?${query.toString()}` : '';
  return api.request(`/v1/admin/jobs${suffix}`, { schema: adminJobListSchema, signal });
}

export const retryJob = (id: string) =>
  api.request(`/v1/admin/jobs/${id}/retry`, { method: 'POST', schema: adminJobSchema });
