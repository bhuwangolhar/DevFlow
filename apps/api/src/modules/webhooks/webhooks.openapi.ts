import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  createdWebhookSchema,
  createWebhookSchema,
  deliveryListQuerySchema,
  deliveryListSchema,
  errorResponseSchema,
  deliverySchema,
  updateWebhookSchema,
  webhookListSchema,
  webhookSchema,
} from '@devflow/shared';
import { z } from 'zod';
import { jsonContent } from '../../common/openapi/json-content';
import { deliveryParamsSchema, webhookParamsSchema } from './webhooks.controller';

export function registerWebhookPaths(registry: OpenAPIRegistry): void {
  const base = '/api/v1/projects/{projectId}/webhooks';
  const project = z.object({ projectId: z.uuid() });
  const common = { tags: ['Webhooks'], security: [{ bearerAuth: [] }] };
  const error = { description: 'Error', ...jsonContent(errorResponseSchema) };

  registry.registerPath({
    ...common,
    method: 'get',
    path: base,
    summary: 'List webhooks (maintainer)',
    request: { params: project },
    responses: {
      200: { description: 'Webhooks', ...jsonContent(webhookListSchema) },
      default: error,
    },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: base,
    summary: 'Add a webhook; the secret is shown only here (maintainer)',
    request: { params: project, body: jsonContent(createWebhookSchema) },
    responses: {
      201: { description: 'Created', ...jsonContent(createdWebhookSchema) },
      default: error,
    },
  });
  registry.registerPath({
    ...common,
    method: 'patch',
    path: `${base}/{webhookId}`,
    summary: 'Change, enable or disable (maintainer)',
    request: { params: webhookParamsSchema, body: jsonContent(updateWebhookSchema) },
    responses: { 200: { description: 'Updated', ...jsonContent(webhookSchema) }, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'delete',
    path: `${base}/{webhookId}`,
    summary: 'Delete with its delivery log (maintainer)',
    request: { params: webhookParamsSchema },
    responses: { 204: { description: 'Deleted' }, default: error },
  });
  registry.registerPath({
    ...common,
    method: 'get',
    path: `${base}/{webhookId}/deliveries`,
    summary: 'Delivery log, newest first (maintainer)',
    request: { params: webhookParamsSchema, query: deliveryListQuerySchema },
    responses: {
      200: { description: 'A page', ...jsonContent(deliveryListSchema) },
      default: error,
    },
  });
  registry.registerPath({
    ...common,
    method: 'post',
    path: `${base}/{webhookId}/deliveries/{deliveryId}/redeliver`,
    summary: 'Send a finished delivery again (maintainer)',
    request: { params: deliveryParamsSchema },
    responses: { 202: { description: 'Queued', ...jsonContent(deliverySchema) }, default: error },
  });
}
