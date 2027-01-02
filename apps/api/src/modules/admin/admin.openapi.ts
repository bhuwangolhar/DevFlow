import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  adminJobListSchema,
  adminJobSchema,
  adminStatusSchema,
  errorResponseSchema,
  jobListQuerySchema,
} from '@devflow/shared';
import { jsonContent } from '../../common/openapi/json-content';
import { jobParamsSchema } from './admin.controller';

export function registerAdminPaths(registry: OpenAPIRegistry): void {
  const common = { tags: ['Admin'], security: [{ bearerAuth: [] }] };
  const error = { description: 'Error', ...jsonContent(errorResponseSchema) };

  registry.registerPath({
    ...common,
    method: 'get',
    path: '/api/v1/admin/status',
    summary: 'Is the signed-in user an operator?',
    responses: {
      200: { description: 'Answer', ...jsonContent(adminStatusSchema) },
      default: error,
    },
  });
  registry.registerPath({
    ...common,
    method: 'get',
    path: '/api/v1/admin/jobs',
    summary: 'The job queue, newest first (operators)',
    request: { query: jobListQuerySchema },
    responses: {
      200: { description: 'A page', ...jsonContent(adminJobListSchema) },
      default: error,
    },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: '/api/v1/admin/jobs/{id}/retry',
    summary: 'Queue a failed or dead job again (operators)',
    request: { params: jobParamsSchema },
    responses: { 202: { description: 'Queued', ...jsonContent(adminJobSchema) }, default: error },
  });
}
