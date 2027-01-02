import { eventSchema, type ActivityEvent, type EventListQuery } from '@devflow/shared';
import type { Database } from '../../db/client';
import { createUsersService } from '../users';
import { createEventsRepository, type EventRow } from './events.repository';

export function createEventsService(db: Database) {
  const repository = createEventsRepository(db);
  async function toDtos(rows: EventRow[]): Promise<ActivityEvent[]> {
    const people = await createUsersService(db).findByIds([
      ...new Set(rows.map((row) => row.actorId)),
    ]);
    const actors = new Map(people.map((user) => [user.id, user]));

    // Parsing checks the stored JSON against the contract and drops fields it does not name.
    return rows.map((row) =>
      eventSchema.parse({
        id: row.id,
        type: row.type,
        entityId: row.entityId,
        actor: actors.get(row.actorId),
        payload: row.payload,
        createdAt: row.createdAt.toISOString(),
      }),
    );
  }

  return {
    /** Oldest first: what a live subscriber has not seen yet. */
    async listAfter(projectId: string, after: number, limit: number): Promise<ActivityEvent[]> {
      return toDtos(await repository.listAfter(projectId, after, limit));
    },

    async latestId(projectId: string): Promise<number> {
      const [row] = await repository.list(projectId, 0, undefined);
      return row?.id ?? 0;
    },

    async list(projectId: string, { cursor, limit }: EventListQuery) {
      const rows = await repository.list(projectId, limit, cursor);
      const items = await toDtos(rows.slice(0, limit));
      return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
    },
  };
}

export type EventsService = ReturnType<typeof createEventsService>;
