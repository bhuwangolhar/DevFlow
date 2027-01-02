import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  commentListQuerySchema,
  commentListSchema,
  commentSchema,
  createCommentSchema,
  errorResponseSchema,
  updateCommentSchema,
} from '@devflow/shared';
import { jsonContent } from '../../common/openapi/json-content';
import { commentParamsSchema } from './comments.controller';
import { issueParamsSchema } from './issues.schemas';

export function registerCommentPaths(registry: OpenAPIRegistry): void {
  const base = '/api/v1/projects/{projectId}/issues/{number}/comments';
  const common = { tags: ['Comments'], security: [{ bearerAuth: [] }] };
  const error = { description: 'Error', ...jsonContent(errorResponseSchema) };
  const one = { description: 'The comment', ...jsonContent(commentSchema) };

  registry.registerPath({
    ...common,
    method: 'get',
    path: base,
    summary: 'List comments, oldest first (viewer)',
    request: { params: issueParamsSchema, query: commentListQuerySchema },
    responses: {
      200: { description: 'A page', ...jsonContent(commentListSchema) },
      default: error,
    },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: base,
    summary: 'Comment (contributor)',
    request: { params: issueParamsSchema, body: jsonContent(createCommentSchema) },
    responses: { 201: one, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'patch',
    path: `${base}/{commentId}`,
    summary: 'Edit your own comment (contributor)',
    request: { params: commentParamsSchema, body: jsonContent(updateCommentSchema) },
    responses: { 200: one, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'delete',
    path: `${base}/{commentId}`,
    summary: 'Delete your own comment, or any as maintainer',
    request: { params: commentParamsSchema },
    responses: { 204: { description: 'Deleted' }, default: error },
  });
}
