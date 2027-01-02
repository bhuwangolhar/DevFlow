import {
  duplicatesSchema,
  issueListSchema,
  issueSchema,
  type CreateIssue,
  type DuplicateCheck,
  type UpdateIssue,
} from '@devflow/shared';
import { api } from '@/lib/api';

export interface IssueFilters {
  state: string;
  label: string;
  assignee: string;
  q: string;
}

const base = (projectId: string) => `/v1/projects/${projectId}/issues`;

export function fetchIssues(
  projectId: string,
  filters: IssueFilters,
  cursor: string,
  signal: AbortSignal,
) {
  // Empty filters are left out: the API rejects empty values.
  const query = new URLSearchParams(
    Object.entries({ ...filters, cursor }).filter(([, value]) => value !== ''),
  ).toString();
  return api.request(`${base(projectId)}${query ? `?${query}` : ''}`, {
    schema: issueListSchema,
    signal,
  });
}

export const fetchIssue = (projectId: string, number: string, signal: AbortSignal) =>
  api.request(`${base(projectId)}/${number}`, { schema: issueSchema, signal });

export const createIssue = (projectId: string, body: CreateIssue) =>
  api.request(base(projectId), { method: 'POST', body, schema: issueSchema });

export const updateIssue = (projectId: string, number: number, body: UpdateIssue) =>
  api.request(`${base(projectId)}/${String(number)}`, {
    method: 'PATCH',
    body,
    schema: issueSchema,
  });

export const fetchDuplicates = (projectId: string, number: string, signal: AbortSignal) =>
  api.request(`${base(projectId)}/${number}/duplicates`, { schema: duplicatesSchema, signal });

export const checkDraft = (projectId: string, body: DuplicateCheck, signal: AbortSignal) =>
  api.request(`${base(projectId)}/duplicates`, {
    method: 'POST',
    body,
    schema: duplicatesSchema,
    signal,
  });
