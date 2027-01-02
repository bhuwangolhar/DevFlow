import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { errorResponseSchema, eventListQuerySchema, eventListSchema } from '@devflow/shared';
import { z } from 'zod';
import { jsonContent } from '../../common/openapi/json-content';

export function registerEventPaths(registry: OpenAPIRegistry): void {
  registry.registerPath({
    method: 'get',
    path: '/api/v1/projects/{projectId}/events',
    tags: ['Events'],
    summary: 'Activity timeline, newest first (viewer)',
    security: [{ bearerAuth: [] }],
    request: { params: z.object({ projectId: z.uuid() }), query: eventListQuerySchema },
    responses: {
      200: { description: 'A page', ...jsonContent(eventListSchema) },
      default: { description: 'Error', ...jsonContent(errorResponseSchema) },
    },
  });
}
