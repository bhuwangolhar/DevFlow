import {
  adminJobListSchema,
  adminJobSchema,
  JOB_STATES,
  type AdminJob,
  type AdminJobList,
  type JobListQuery,
} from '@devflow/shared';
import { ConflictError, NotFoundError } from '../../common/errors/app-error';
import { decodeCursor, encodeCursor } from '../../common/pagination';
import { createUnitOfWork } from '../../common/unit-of-work';
import type { Database } from '../../db/client';
import { createJobsRepository, type JobHandler, type JobRow } from '../jobs';
import { createUsersService } from '../users';

/** How many more tries an operator's retry grants. */
const RETRY_ATTEMPTS = 3;

const toDto = (row: JobRow): AdminJob =>
  adminJobSchema.parse({
    ...row,
    runAt: row.runAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  });

export interface AdminServiceOptions {
  db: Database;
  adminLogins: readonly string[];
  handlers: readonly JobHandler[];
}

export function createAdminService({ db, adminLogins, handlers }: AdminServiceOptions) {
  const repository = createJobsRepository(db);
  const unitOfWork = createUnitOfWork(db);
  const byType = new Map(handlers.map((handler) => [handler.type, handler]));

  return {
    async isAdmin(userId: string): Promise<boolean> {
      if (adminLogins.length === 0) return false;
      const user = await createUsersService(db).findById(userId);
      return user !== undefined && adminLogins.includes(user.login.toLowerCase());
    },

    async list({ status, cursor, limit }: JobListQuery): Promise<AdminJobList> {
      const before = cursor ? decodeCursor(cursor) : undefined;
      const [rows, counts] = await Promise.all([
        repository.list({ status, before, limit }),
        repository.countByStatus(),
      ]);
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return adminJobListSchema.parse({
        items: page.map(toDto),
        nextCursor:
          rows.length > limit && last
            ? encodeCursor({ createdAt: last.cursorAt, id: last.id })
            : null,
        counts: Object.fromEntries(JOB_STATES.map((state) => [state, counts[state] ?? 0])),
      });
    },

    retry(id: string): Promise<AdminJob> {
      return unitOfWork(async (tx) => {
        const job = await createJobsRepository(tx).retry(id, RETRY_ATTEMPTS);
        // Unknown, or not in a state that can be retried. Both clicks of a double click
        // cannot succeed, because the first one queues it.
        if (!job) throw new ConflictError('Only a failed or dead job can be retried');
        const handler = byType.get(job.type);
        if (!handler) throw new NotFoundError('No handler for this job type');
        await handler.onRetry?.(tx, job.payload);
        return toDto(job);
      });
    },
  };
}

export type AdminService = ReturnType<typeof createAdminService>;
