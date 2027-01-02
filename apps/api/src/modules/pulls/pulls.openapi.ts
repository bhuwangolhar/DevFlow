import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  branchProtectionSchema,
  checkListSchema,
  checkSchema,
  createPullCommentSchema,
  createPullSchema,
  createReviewSchema,
  pullCommentListSchema,
  pullCommentSchema,
  reviewListSchema,
  reportCheckSchema,
  reviewSchema,
  createRevisionSchema,
  errorResponseSchema,
  mergeabilitySchema,
  pullFileListSchema,
  pullListQuerySchema,
  pullListSchema,
  pullSchema,
  prSummaryViewSchema,
} from '@devflow/shared';
import { z } from 'zod';
import { jsonContent } from '../../common/openapi/json-content';
import { pullParamsSchema } from './pulls.controller';
import { threadParamsSchema } from './reviews.controller';

export function registerPullPaths(registry: OpenAPIRegistry): void {
  const base = '/api/v1/projects/{projectId}/pulls';
  const project = z.object({ projectId: z.uuid() });
  const common = { tags: ['Pull requests'], security: [{ bearerAuth: [] }] };
  const error = { description: 'Error', ...jsonContent(errorResponseSchema) };
  const one = { description: 'The pull request', ...jsonContent(pullSchema) };

  registry.registerPath({
    ...common,
    method: 'get',
    path: base,
    summary: 'List pull requests (viewer)',
    request: { params: project, query: pullListQuerySchema },
    responses: { 200: { description: 'A page', ...jsonContent(pullListSchema) }, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: base,
    summary: 'Open a pull request from a pasted diff (contributor)',
    request: { params: project, body: jsonContent(createPullSchema) },
    responses: { 201: one, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'get',
    path: `${base}/{number}`,
    summary: 'Get a pull request (viewer)',
    request: { params: pullParamsSchema },
    responses: { 200: one, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'get',
    path: `${base}/{number}/files`,
    summary: 'Changed files with their patches (viewer)',
    request: { params: pullParamsSchema },
    responses: {
      200: { description: 'Files', ...jsonContent(pullFileListSchema) },
      default: error,
    },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: `${base}/{number}/revisions`,
    summary: 'Replace the diff, as a new push (author or maintainer)',
    request: { params: pullParamsSchema, body: jsonContent(createRevisionSchema) },
    responses: { 201: one, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: `${base}/{number}/ready`,
    summary: 'Mark a draft as ready (author or maintainer)',
    request: { params: pullParamsSchema },
    responses: { 200: one, default: error },
  });

  const extra = [
    ['get', 'reviews', 'Reviews and where reviewers stand (viewer)', reviewListSchema, undefined],
    ['post', 'reviews', 'Submit a review (contributor)', reviewSchema, createReviewSchema],
    ['get', 'checks', 'Checks for the current head (viewer)', checkListSchema, undefined],
    ['post', 'checks', 'Report a check (API token, checks:write)', checkSchema, reportCheckSchema],
    [
      'get',
      'mergeability',
      'Whether it can merge, and why not (viewer)',
      mergeabilitySchema,
      undefined,
    ],
    ['get', 'comments', 'Line comment threads (viewer)', pullCommentListSchema, undefined],
    ['post', 'comments', 'Comment on a line or reply', pullCommentSchema, createPullCommentSchema],
  ] as const;
  for (const [method, name, summary, response, body] of extra) {
    registry.registerPath({
      ...common,
      method,
      path: `${base}/{number}/${name}`,
      summary,
      request: { params: pullParamsSchema, ...(body && { body: jsonContent(body) }) },
      responses: {
        [method === 'post' ? 201 : 200]: { description: 'Success', ...jsonContent(response) },
        default: error,
      },
    });
  }
  for (const action of ['resolve', 'unresolve']) {
    registry.registerPath({
      ...common,
      method: 'post',
      path: `${base}/{number}/comments/{commentId}/${action}`,
      summary: `${action === 'resolve' ? 'Resolve' : 'Reopen'} a thread (contributor)`,
      request: { params: threadParamsSchema },
      responses: {
        200: { description: 'The thread', ...jsonContent(pullCommentSchema) },
        default: error,
      },
    });
  }
  registry.registerPath({
    ...common,
    method: 'post',
    path: `${base}/{number}/merge`,
    summary: 'Merge and close the issues it fixes (maintainer)',
    request: {
      params: pullParamsSchema,
      body: jsonContent(z.object({ expectedHeadSha: z.string() })),
    },
    responses: { 200: one, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: `${base}/{number}/close`,
    summary: 'Close without merging (author or maintainer)',
    request: { params: pullParamsSchema },
    responses: { 200: one, default: error },
  });
  for (const method of ['get', 'put'] as const) {
    registry.registerPath({
      ...common,
      method,
      path: '/api/v1/projects/{projectId}/branch-protection',
      summary: method === 'get' ? 'Rules (viewer)' : 'Replace all rules (maintainer)',
      request: {
        params: project,
        ...(method === 'put' && { body: jsonContent(branchProtectionSchema) }),
      },
      responses: {
        200: { description: 'Rules', ...jsonContent(branchProtectionSchema) },
        default: error,
      },
    });
  }
  const view = {
    description: 'The summary and where it stands',
    ...jsonContent(prSummaryViewSchema),
  };
  registry.registerPath({
    ...common,
    method: 'get',
    path: `${base}/{number}/ai-summary`,
    summary: 'AI summary (viewer)',
    request: { params: pullParamsSchema },
    responses: { 200: view, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: `${base}/{number}/ai-summary/regenerate`,
    summary: 'Write the AI summary again (contributor, session only)',
    request: { params: pullParamsSchema },
    responses: { 202: view, default: error },
  });
}
