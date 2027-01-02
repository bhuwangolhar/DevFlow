import { createWebhookSchema, deliveryListQuerySchema, updateWebhookSchema } from '@devflow/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { validate } from '../../common/middleware/validate';
import { getMembership } from '../projects';
import type { WebhooksService } from './webhooks.service';

export const webhookParamsSchema = z.object({ projectId: z.uuid(), webhookId: z.uuid() });

export const deliveryParamsSchema = webhookParamsSchema.extend({ deliveryId: z.uuid() });

export const redeliverRequest = validate({ params: deliveryParamsSchema });
export const createWebhookRequest = validate({ body: createWebhookSchema });
export const updateWebhookRequest = validate({
  params: webhookParamsSchema,
  body: updateWebhookSchema,
});
export const webhookRequest = validate({ params: webhookParamsSchema });
export const listDeliveriesRequest = validate({
  params: webhookParamsSchema,
  query: deliveryListQuerySchema,
});

export function createWebhooksController(service: WebhooksService) {
  return {
    list: async (_req: Request, res: Response): Promise<void> => {
      res.json({ items: await service.list(getMembership(res).projectId) });
    },
    create: async (req: Request, res: Response): Promise<void> => {
      const { projectId, userId } = getMembership(res);
      const created = await service.create(projectId, userId, createWebhookRequest.data(req).body);
      // The response carries the secret, so nothing may keep a copy.
      res.set('Cache-Control', 'no-store').status(201).json(created);
    },
    update: async (req: Request, res: Response): Promise<void> => {
      const { params, body } = updateWebhookRequest.data(req);
      res.json(await service.update(getMembership(res).projectId, params.webhookId, body));
    },
    remove: async (req: Request, res: Response): Promise<void> => {
      const { params } = webhookRequest.data(req);
      await service.remove(getMembership(res).projectId, params.webhookId);
      res.status(204).end();
    },
    redeliver: async (req: Request, res: Response): Promise<void> => {
      const { webhookId, deliveryId } = redeliverRequest.data(req).params;
      const { projectId } = getMembership(res);
      // Accepted, not done: the worker sends it.
      res.status(202).json(await service.redeliver(projectId, webhookId, deliveryId));
    },
    deliveries: async (req: Request, res: Response): Promise<void> => {
      const { params, query } = listDeliveriesRequest.data(req);
      res.json(await service.deliveries(getMembership(res).projectId, params.webhookId, query));
    },
  };
}
