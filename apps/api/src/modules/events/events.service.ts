import { eventSchema, type ActivityEvent, type EventListQuery } from '@devflow/shared';
import type { Database } from '../../db/client';
import { createUsersService } from '../users';
import { createEventsRepository } from './events.repository';

export function createEventsService(db: Database) {
  const repository = createEventsRepository(db);
  return {
    async list(projectId: string, { cursor, limit }: EventListQuery) {
      const rows = await repository.list(projectId, limit, cursor);
      const page = rows.slice(0, limit);
      const people = await createUsersService(db).findByIds([
        ...new Set(page.map((row) => row.actorId)),
      ]);
      const actors = new Map(people.map((user) => [user.id, user]));

      // Parsing checks the stored JSON against the contract and drops fields it does not name.
      const items: ActivityEvent[] = page.map((row) =>
        eventSchema.parse({
          id: row.id,
          type: row.type,
          entityId: row.entityId,
          actor: actors.get(row.actorId),
          payload: row.payload,
          createdAt: row.createdAt.toISOString(),
        }),
      );
      return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
    },
  };
}

export type EventsService = ReturnType<typeof createEventsService>;
