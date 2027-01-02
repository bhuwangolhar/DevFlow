import {
  mergeabilitySchema,
  prSummaryViewSchema,
  checkListSchema,
  pullCommentListSchema,
  pullCommentSchema,
  pullFileListSchema,
  pullListSchema,
  pullSchema,
  reviewListSchema,
  reviewSchema,
  type CreatePullComment,
  type CreateReview,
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

export const fetchReviews = (projectId: string, number: string, signal: AbortSignal) =>
  api.request(`${base(projectId)}/${number}/reviews`, { schema: reviewListSchema, signal });

export const submitReview = (projectId: string, number: string, body: CreateReview) =>
  api.request(`${base(projectId)}/${number}/reviews`, {
    method: 'POST',
    body,
    schema: reviewSchema,
  });

export const fetchComments = (projectId: string, number: string, signal: AbortSignal) =>
  api.request(`${base(projectId)}/${number}/comments`, { schema: pullCommentListSchema, signal });

export const addComment = (projectId: string, number: string, body: CreatePullComment) =>
  api.request(`${base(projectId)}/${number}/comments`, {
    method: 'POST',
    body,
    schema: pullCommentSchema,
  });

export const setResolved = (projectId: string, number: string, id: string, resolved: boolean) =>
  api.request(`${base(projectId)}/${number}/comments/${id}/${resolved ? 'resolve' : 'unresolve'}`, {
    method: 'POST',
    schema: pullCommentSchema,
  });

export const mergePull = (projectId: string, number: string, expectedHeadSha: string) =>
  api.request(`${base(projectId)}/${number}/merge`, {
    method: 'POST',
    body: { expectedHeadSha },
    schema: pullSchema,
  });

export const closePull = (projectId: string, number: string) =>
  api.request(`${base(projectId)}/${number}/close`, { method: 'POST', schema: pullSchema });

export const fetchChecks = (projectId: string, number: string, signal: AbortSignal) =>
  api.request(`${base(projectId)}/${number}/checks`, { schema: checkListSchema, signal });

export const fetchMergeability = (projectId: string, number: string, signal: AbortSignal) =>
  api.request(`${base(projectId)}/${number}/mergeability`, { schema: mergeabilitySchema, signal });

export const fetchSummary = (projectId: string, number: string, signal: AbortSignal) =>
  api.request(`${base(projectId)}/${number}/ai-summary`, { schema: prSummaryViewSchema, signal });

export const regenerateSummary = (projectId: string, number: string) =>
  api.request(`${base(projectId)}/${number}/ai-summary/regenerate`, {
    method: 'POST',
    schema: prSummaryViewSchema,
  });
