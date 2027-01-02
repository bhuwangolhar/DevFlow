import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  apiTokenListSchema,
  createdTokenSchema,
  createTokenSchema,
  errorResponseSchema,
} from '@devflow/shared';
import { z } from 'zod';
import { jsonContent } from '../../common/openapi/json-content';

export function registerTokenPaths(registry: OpenAPIRegistry): void {
  const common = { tags: ['API tokens'], security: [{ bearerAuth: [] }] };
  const error = { description: 'Error', ...jsonContent(errorResponseSchema) };
  registry.registerPath({
    ...common,
    method: 'get',
    path: '/api/v1/me/tokens',
    summary: 'My active tokens (session only)',
    responses: {
      200: { description: 'Tokens', ...jsonContent(apiTokenListSchema) },
      default: error,
    },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: '/api/v1/me/tokens',
    summary: 'Create a token, shown once (session only)',
    request: { body: jsonContent(createTokenSchema) },
    responses: {
      201: { description: 'The token', ...jsonContent(createdTokenSchema) },
      default: error,
    },
  });
  registry.registerPath({
    ...common,
    method: 'delete',
    path: '/api/v1/me/tokens/{id}',
    summary: 'Revoke a token (session only)',
    request: { params: z.object({ id: z.uuid() }) },
    responses: { 204: { description: 'Revoked' }, default: error },
  });
}
