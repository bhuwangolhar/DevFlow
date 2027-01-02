import { Router } from 'express';
import { createSecretBox } from '../../common/crypto/secret-box';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Env } from '../../config/env';
import type { Database } from '../../db/client';
import type { Access } from '../api-tokens';
import type { JobHandler } from '../jobs';
import { createProjectGuard } from '../projects';
import { createDeliveryHandler } from './deliver-webhook';
import type { TargetPolicy } from './address-guard';
import { createWebhookSender } from './webhook-sender';
import {
  createWebhookRequest,
  createWebhooksController,
  listDeliveriesRequest,
  redeliverRequest,
  updateWebhookRequest,
  webhookRequest,
} from './webhooks.controller';
import { createWebhooksService } from './webhooks.service';

export { queueDeliveries, type RecordedEvent } from './fan-out';
export { registerWebhookPaths } from './webhooks.openapi';

function targetPolicy(env: Env): TargetPolicy {
  const allowPrivate = env.ALLOW_PRIVATE_WEBHOOK_TARGETS;
  // The development flag also permits plain http, for a receiver on this machine.
  return { allowPrivate, requireHttps: env.NODE_ENV === 'production' && !allowPrivate };
}

export function createWebhookJobHandlers(env: Env, db: Database): JobHandler[] {
  const secretBox = createSecretBox(env.ENCRYPTION_KEY);
  return [createDeliveryHandler({ db, secretBox, send: createWebhookSender(targetPolicy(env)) })];
}

/** Mounted at /api/v1/projects/:projectId/webhooks. Sessions only, maintainers only. */
export function createWebhooksModule({
  db,
  env,
  access,
}: {
  db: Database;
  env: Env;
  access: Access;
}): Router {
  const controller = createWebhooksController(
    createWebhooksService({
      db,
      secretBox: createSecretBox(env.ENCRYPTION_KEY),
      policy: targetPolicy(env),
    }),
  );
  const maintainer = [access.sessionOnly, createProjectGuard(db)('maintainer')];
  // Sign-in comes first, so the limit counts per user and anonymous calls cannot use it up.
  const write = [access.sessionOnly, createRateLimit(60), createProjectGuard(db)('maintainer')];
  const router = Router({ mergeParams: true });
  router.get('/', ...maintainer, controller.list);
  router.post('/', ...write, createWebhookRequest, controller.create);
  router.patch('/:webhookId', ...write, updateWebhookRequest, controller.update);
  router.delete('/:webhookId', ...write, webhookRequest, controller.remove);
  router.get('/:webhookId/deliveries', ...maintainer, listDeliveriesRequest, controller.deliveries);
  router.post(
    '/:webhookId/deliveries/:deliveryId/redeliver',
    ...write,
    redeliverRequest,
    controller.redeliver,
  );
  return router;
}
