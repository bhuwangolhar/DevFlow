import {
  pullFileListSchema,
  pullListSchema,
  pullSchema,
  type CreatePull,
  type CreateRevision,
} from '@devflow/shared';
import { api } from '@/lib/api';

const base = (projectId: string) => `/v1/projects/${projectId}/pulls`;

export function fetchPulls(projectId: string, status: string, cursor: string, signal: AbortSignal) {
  const query = new URLSearchParams(
    Object.entries({ status, cursor }).filter(([, value]) => value !== ''),
  ).toString();
  return api.request(`${base(projectId)}${query ? `?${query}` : ''}`, {
    schema: pullListSchema,
    signal,
  });
}

export const fetchPull = (projectId: string, number: string, signal: AbortSignal) =>
  api.request(`${base(projectId)}/${number}`, { schema: pullSchema, signal });

export const fetchFiles = (projectId: string, number: string, signal: AbortSignal) =>
  api.request(`${base(projectId)}/${number}/files`, { schema: pullFileListSchema, signal });

export const createPull = (projectId: string, body: CreatePull) =>
  api.request(base(projectId), { method: 'POST', body, schema: pullSchema });

export const addRevision = (projectId: string, number: string, body: CreateRevision) =>
  api.request(`${base(projectId)}/${number}/revisions`, {
    method: 'POST',
    body,
    schema: pullSchema,
  });

export const markReady = (projectId: string, number: string) =>
  api.request(`${base(projectId)}/${number}/ready`, { method: 'POST', schema: pullSchema });
