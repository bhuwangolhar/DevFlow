import type { EventPayload, EventType } from '@devflow/shared';
import type { Transaction } from '../../common/unit-of-work';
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
export function recordEvent<T extends EventType>(
  tx: Transaction,
  { type, ...event }: EventInput<T>,
): Promise<number> {
  const [entityType = type] = type.split('.');
  return insertEventInOrder(tx, { ...event, type, entityType });
}
