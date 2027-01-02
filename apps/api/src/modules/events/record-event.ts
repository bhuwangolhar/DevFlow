import type { EventPayload, EventType } from '@devflow/shared';
import type { Transaction } from '../../common/unit-of-work';
import { queueDeliveries } from '../webhooks';
import { insertEventInOrder } from './events.repository';

export interface EventInput<T extends EventType> {
  type: T;
  projectId: string;
  actorId: string;
  entityId: string;
  payload: EventPayload<T>;
}

/**
 * Takes a transaction, not the database, so an event cannot be written apart from its change.
 * Call it after every other write in that transaction: it takes a lock held until commit.
 */
export async function recordEvent<T extends EventType>(
  tx: Transaction,
  { type, ...event }: EventInput<T>,
): Promise<number> {
  const [entityType = type] = type.split('.');
  const row = await insertEventInOrder(tx, { ...event, type, entityType });
  await queueDeliveries(tx, { ...event, ...row, type, entityType });
  return row.id;
}
