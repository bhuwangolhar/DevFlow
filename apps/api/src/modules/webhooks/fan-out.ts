import { webhookEnvelopeSchema } from '@devflow/shared';
import type { Transaction } from '../../common/unit-of-work';
import { enqueue } from '../jobs';
import { createProjectCatalog } from '../projects';
import { createUsersService } from '../users';
import { deliverWebhook } from './deliver-webhook';
import { createWebhooksRepository } from './webhooks.repository';

export interface RecordedEvent {
  id: number;
  projectId: string;
  actorId: string;
  type: string;
  entityType: string;
  entityId: string;
  payload: unknown;
  createdAt: Date;
}

/**
 * Runs in the transaction that wrote the event: the deliveries and their jobs exist
 * exactly when the change does. Nothing here talks to the network.
 */
export async function queueDeliveries(tx: Transaction, event: RecordedEvent): Promise<void> {
  const repository = createWebhooksRepository(tx);
  const subscriptionIds = await repository.listSubscribedIds(event.projectId, event.type);
  if (subscriptionIds.length === 0) return;

  const project = await createProjectCatalog(tx).summary(event.projectId);
  const actor = await createUsersService(tx).findById(event.actorId);
  const envelope = webhookEnvelopeSchema.parse({
    id: event.id,
    type: event.type,
    createdAt: event.createdAt.toISOString(),
    project,
    actor,
    data: {
      ...(event.payload as Record<string, unknown>),
      entityType: event.entityType,
      entityId: event.entityId,
    },
  });

  const deliveryIds = await repository.insertDeliveries(subscriptionIds, event.id, envelope);
  for (const deliveryId of deliveryIds) {
    await enqueue(tx, deliverWebhook, { deliveryId, attempt: 0 });
  }
}
