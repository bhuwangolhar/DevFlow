import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  createPullSchema,
  createRevisionSchema,
  errorResponseSchema,
  pullFileListSchema,
  pullListQuerySchema,
  pullListSchema,
  pullSchema,
} from '@devflow/shared';
import { z } from 'zod';
import { jsonContent } from '../../common/openapi/json-content';
import { pullParamsSchema } from './pulls.controller';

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
}
