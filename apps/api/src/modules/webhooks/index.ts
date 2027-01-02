import { Router } from 'express';
import { createSecretBox } from '../../common/crypto/secret-box';
import { createRateLimit } from '../../common/middleware/rate-limit';
import type { Env } from '../../config/env';
import type { Database } from '../../db/client';
import type { Access } from '../api-tokens';
import type { JobHandler } from '../jobs';
import { createProjectGuard } from '../projects';
import { createDeliveryHandler } from './deliver-webhook';
import { sendWebhook } from './webhook-sender';
import {
  createWebhookRequest,
  createWebhooksController,
  listDeliveriesRequest,
  updateWebhookRequest,
  webhookRequest,
} from './webhooks.controller';
import { createWebhooksService } from './webhooks.service';

export { queueDeliveries, type RecordedEvent } from './fan-out';
export { registerWebhookPaths } from './webhooks.openapi';

export function createWebhookJobHandlers(env: Env, db: Database): JobHandler[] {
  const secretBox = createSecretBox(env.ENCRYPTION_KEY);
  return [createDeliveryHandler({ db, secretBox, send: sendWebhook })];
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
      // An https origin means a public server, where an unchecked URL could reach inside.
      enabled: !env.APP_ORIGIN.startsWith('https:'),
    }),
  );
  const maintainer = [access.sessionOnly, createProjectGuard(db)('maintainer')];
  const write = [createRateLimit(60), ...maintainer];
  const router = Router({ mergeParams: true });
  router.get('/', ...maintainer, controller.list);
  router.post('/', ...write, createWebhookRequest, controller.create);
  router.patch('/:webhookId', ...write, updateWebhookRequest, controller.update);
  router.delete('/:webhookId', ...write, webhookRequest, controller.remove);
  router.get('/:webhookId/deliveries', ...maintainer, listDeliveriesRequest, controller.deliveries);
  return router;
}
