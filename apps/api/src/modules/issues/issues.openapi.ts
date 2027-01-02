import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  boardSchema,
  createIssueSchema,
  duplicateCheckSchema,
  duplicatesSchema,
  errorResponseSchema,
  issueListQuerySchema,
  issueListSchema,
  issueSchema,
  moveIssueSchema,
  updateIssueSchema,
} from '@devflow/shared';
import { z } from 'zod';
import { jsonContent } from '../../common/openapi/json-content';
import { issueParamsSchema } from './issues.schemas';

export function registerIssuePaths(registry: OpenAPIRegistry): void {
  const base = '/api/v1/projects/{projectId}/issues';
  const project = z.object({ projectId: z.uuid() });
  const common = { tags: ['Issues'], security: [{ bearerAuth: [] }] };
  const error = { description: 'Error', ...jsonContent(errorResponseSchema) };
  const one = { description: 'The issue', ...jsonContent(issueSchema) };

  registry.registerPath({
    ...common,
    method: 'get',
    path: base,
    summary: 'List and search issues (viewer)',
    request: { params: project, query: issueListQuerySchema },
    responses: { 200: { description: 'A page', ...jsonContent(issueListSchema) }, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: base,
    summary: 'Create an issue (contributor)',
    request: { params: project, body: jsonContent(createIssueSchema) },
    responses: { 201: one, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'get',
    path: `${base}/{number}`,
    summary: 'Get an issue (viewer)',
    request: { params: issueParamsSchema },
    responses: { 200: one, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'patch',
    path: `${base}/{number}`,
    summary: 'Update an issue (contributor)',
    request: { params: issueParamsSchema, body: jsonContent(updateIssueSchema) },
    responses: { 200: one, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: `${base}/{number}/move`,
    summary: 'Move a card (contributor)',
    request: { params: issueParamsSchema, body: jsonContent(moveIssueSchema) },
    responses: { 200: one, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'get',
    path: '/api/v1/projects/{projectId}/board',
    summary: 'Columns and cards in board order (viewer)',
    request: { params: project },
    responses: { 200: { description: 'The board', ...jsonContent(boardSchema) }, default: error },
  });
  const duplicates = { description: 'Similar issues', ...jsonContent(duplicatesSchema) };
  registry.registerPath({
    ...common,
    method: 'get',
    path: `${base}/{number}/duplicates`,
    summary: 'Possible duplicates of an issue (viewer)',
    request: { params: issueParamsSchema },
    responses: { 200: duplicates, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: `${base}/duplicates`,
    summary: 'Possible duplicates of a draft (contributor, session only)',
    request: { params: project, body: jsonContent(duplicateCheckSchema) },
    responses: { 200: duplicates, default: error },
  });
}
