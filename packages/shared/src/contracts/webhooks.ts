import { z } from 'zod';
import { eventPayloads, type EventType } from './events';

export const WEBHOOK_EVENT_TYPES = Object.keys(eventPayloads) as [EventType, ...EventType[]];
export const DELIVERY_STATUSES = ['pending', 'succeeded', 'failed', 'dead'] as const;

const webhookUrl = z
  .url({ protocol: /^https?$/ })
  .max(500)
  // A regular expression: this package is compiled without the DOM or Node URL type.
  .refine(
    (value) => !/^https?:\/\/[^/?#]*@/i.test(value),
    'must not contain a user name or password',
  );

const eventTypes = z
  .array(z.enum(WEBHOOK_EVENT_TYPES))
  .min(1, 'Choose at least one event')
  .transform((types) => [...new Set(types)]);

export const createWebhookSchema = z
  .object({ url: webhookUrl, eventTypes })
  .meta({ id: 'CreateWebhook' });

export const updateWebhookSchema = z
  .object({
    url: webhookUrl.optional(),
    eventTypes: eventTypes.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), {
    message: 'Nothing to change',
  })
  .meta({ id: 'UpdateWebhook' });

export const webhookSchema = z
  .object({
    id: z.uuid(),
    url: z.string(),
    eventTypes: z.array(z.enum(WEBHOOK_EVENT_TYPES)),
    isActive: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Webhook' });

export const webhookListSchema = z
  .object({ items: z.array(webhookSchema) })
  .meta({ id: 'WebhookList' });

/** The only response that ever contains the signing secret. */
export const createdWebhookSchema = webhookSchema
  .extend({ secret: z.string() })
  .meta({ id: 'CreatedWebhook' });

/** The JSON body a receiver gets. `id` is the event id. */
export const webhookEnvelopeSchema = z.object({
  id: z.number().int(),
  type: z.enum(WEBHOOK_EVENT_TYPES),
  createdAt: z.iso.datetime(),
  project: z.object({ id: z.uuid(), slug: z.string(), name: z.string() }),
  actor: z.object({ id: z.uuid(), login: z.string() }),
  data: z.record(z.string(), z.unknown()),
});

export const deliverySchema = z
  .object({
    id: z.uuid(),
    eventId: z.number().int(),
    eventType: z.enum(WEBHOOK_EVENT_TYPES),
    status: z.enum(DELIVERY_STATUSES),
    attempts: z.number().int(),
    responseStatus: z.number().int().nullable(),
    responseSnippet: z.string().nullable(),
    durationMs: z.number().int().nullable(),
    /** When a failed delivery will be tried again. */
    nextAttemptAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'WebhookDelivery' });

export const deliveryListQuerySchema = z.object({
  cursor: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const deliveryListSchema = z
  .object({ items: z.array(deliverySchema), nextCursor: z.number().int().nullable() })
  .meta({ id: 'WebhookDeliveryList' });

export type CreateWebhook = z.infer<typeof createWebhookSchema>;
export type UpdateWebhook = z.infer<typeof updateWebhookSchema>;
export type Webhook = z.infer<typeof webhookSchema>;
export type CreatedWebhook = z.infer<typeof createdWebhookSchema>;
export type WebhookEnvelope = z.infer<typeof webhookEnvelopeSchema>;
export type WebhookDelivery = z.infer<typeof deliverySchema>;
export type DeliveryListQuery = z.infer<typeof deliveryListQuerySchema>;
